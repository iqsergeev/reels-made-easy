import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  buildStats,
  isStatsPlatform,
  parseStatsPeriod,
  periodBounds,
  postsForAccount,
  type PublishedPost,
  type StatsAccount,
  type StatsPeriod,
  type StatsResult,
} from "./stats";
import type { AccountAnalyticsPost, CachedRow } from "./stats.server";
import { hasActiveSubscription, type SubscriptionProfile } from "./subscription";

export type GetStatsResult =
  | ({
      ok: true;
      /** Аккаунты для переключателя (0046). Один аккаунт или меньше - переключателя нет. */
      accounts: StatsAccount[];
      /** Выбранный аккаунт; null - все вместе. */
      accountId: string | null;
    } & StatsResult)
  | { ok: false; error: "load" | "subscription_required" };

export type GetStatsDeps = {
  now?: Date;
  hasAccess: (userId: string, now: Date) => Promise<boolean>;
  loadPublishedPosts: (now: Date) => Promise<PublishedPost[] | null>;
  loadAccounts: (userId: string) => Promise<StatsAccount[]>;
  loadStatsRows: (ids: string[]) => Promise<CachedRow[] | null>;
  getZernioKey: (userId: string) => Promise<string | undefined>;
  refreshStaleStats: (input: {
    key: string;
    userId: string;
    posts: PublishedPost[];
    rows: CachedRow[];
    now: Date;
  }) => Promise<CachedRow[]>;
  loadAccountAnalyticsPosts: (input: {
    key: string;
    accounts: StatsAccount[];
    fromDate: string;
  }) => Promise<{ posts: AccountAnalyticsPost[] }>;
};

export async function checkStatsAccess(
  admin: SupabaseClient,
  userId: string,
  now: Date,
): Promise<boolean> {
  const { data: profile } = await admin
    .from("profiles")
    .select("subscription_status, subscription_expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (hasActiveSubscription((profile as SubscriptionProfile | null) ?? null, now.getTime())) {
    return true;
  }
  try {
    const { loadUserFeatures } = await import("./user-features");
    return (await loadUserFeatures(admin, userId)).admin;
  } catch {
    return false;
  }
}

export async function resolveGetStats(
  deps: GetStatsDeps,
  input: { userId: string; periodDays?: number | undefined; accountId?: string | null | undefined },
): Promise<GetStatsResult> {
  const now = deps.now ?? new Date();
  const allowed = await deps.hasAccess(input.userId, now);
  if (!allowed) return { ok: false, error: "subscription_required" };

  const periodDays: StatsPeriod = parseStatsPeriod(input.periodDays);
  const allPosts = await deps.loadPublishedPosts(now);
  if (!allPosts) return { ok: false, error: "load" };

  const accounts = await deps.loadAccounts(input.userId);
  const accountId =
    input.accountId && accounts.some((acc) => acc.id === input.accountId) ? input.accountId : null;
  const localPosts = postsForAccount(allPosts, accountId, accounts);
  const ids = [...new Set(localPosts.map((p) => p.zernioPostId))];
  let rows = (await deps.loadStatsRows(ids)) ?? [];

  let mergedPosts = localPosts;
  const key = await deps.getZernioKey(input.userId);
  if (key) {
    const targetAccounts = accountId ? accounts.filter((a) => a.id === accountId) : accounts;
    const { prevFrom } = periodBounds(periodDays, now);
    const fromDate = new Date(prevFrom).toISOString().slice(0, 10);

    const [freshRes, accountRes] = await Promise.all([
      localPosts.length
        ? deps
            .refreshStaleStats({
              key,
              userId: input.userId,
              posts: localPosts,
              rows,
              now,
            })
            .catch((e) => {
              console.error("stats refresh failed", e instanceof Error ? e.message : "unknown");
              return [] as CachedRow[];
            })
        : Promise.resolve([] as CachedRow[]),
      targetAccounts.length
        ? deps
            .loadAccountAnalyticsPosts({
              key,
              accounts: targetAccounts,
              fromDate,
            })
            .catch((e) => {
              console.error("stats account analytics failed", e instanceof Error ? e.message : "unknown");
              return { posts: [] as AccountAnalyticsPost[] };
            })
        : Promise.resolve({ posts: [] as AccountAnalyticsPost[] }),
    ]);

    if (freshRes.length) {
      const byKey = new Map(rows.map((r) => [`${r.zernio_post_id}:${r.platform}`, r]));
      for (const r of freshRes) byKey.set(`${r.zernio_post_id}:${r.platform}`, r);
      rows = [...byKey.values()];
    }

    if (accountRes.posts.length) {
      const { mergeAccountAnalyticsPosts } = await import("./stats.server");
      const merged = mergeAccountAnalyticsPosts({
        localPosts,
        localRows: rows,
        accountPosts: accountRes.posts,
        now,
      });
      mergedPosts = merged.posts;
      rows = merged.rows;
    }
  }

  return { ok: true, accounts, accountId, ...buildStats({ periodDays, now, posts: mergedPosts, rows }) };
}

/**
 * «Статистика»: всё для экрана одним запросом - ролики, просмотры, кодовые слова, комментарии,
 * сравнение с прошлым периодом, разбивка по соцсетям и воронка.
 * Доступно с активной подпиской (полный доступ) или админу. Без подписки Zernio не дёргаем.
 */
export const getStats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        periodDays: z.number().int().optional(),
        /** Один аккаунт Instagram или TikTok; без него - все вместе. */
        accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable().optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<GetStatsResult> => {
    const [
      { supabaseAdmin },
      { loadPublishedPosts, loadStatsRows, refreshStaleStats, loadAccountAnalyticsPosts },
      { loadSocialAccounts },
      { zernioKeyOf },
    ] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./stats.server"),
      import("./social-accounts.server"),
      import("./zernio-key.server"),
    ]);
    const db = context.supabase as unknown as SupabaseClient;
    const admin = supabaseAdmin as unknown as SupabaseClient;

    return resolveGetStats(
      {
        hasAccess: (userId, now) => checkStatsAccess(admin, userId, now),
        loadPublishedPosts: (now) => loadPublishedPosts(db, now),
        loadAccounts: async (userId) => {
          const { items } = await loadSocialAccounts(admin, userId);
          return items.flatMap((item) =>
            isStatsPlatform(item.platform)
              ? [{ id: item.id, platform: item.platform, username: item.username, primary: item.primary }]
              : [],
          );
        },
        loadStatsRows: (ids) => loadStatsRows(db, ids),
        getZernioKey: (userId) => zernioKeyOf(userId),
        refreshStaleStats: (p) => refreshStaleStats({ admin, ...p }),
        loadAccountAnalyticsPosts: (p) => loadAccountAnalyticsPosts(p),
      },
      { userId: context.userId, periodDays: data.periodDays, accountId: data.accountId },
    );
  });
