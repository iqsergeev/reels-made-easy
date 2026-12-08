import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildStats, isStatsPlatform, parseStatsPeriod, postsForAccount, type StatsAccount, type StatsResult } from "./stats";

export type GetStatsResult =
  | ({
      ok: true;
      /** Аккаунты для переключателя (0046). Один аккаунт или меньше - переключателя нет. */
      accounts: StatsAccount[];
      /** Выбранный аккаунт; null - все вместе. */
      accountId: string | null;
    } & StatsResult)
  | { ok: false; error: "load" };

/**
 * «Статистика»: всё для экрана одним запросом - ролики, просмотры, кодовые слова, комментарии,
 * сравнение с прошлым периодом, разбивка по соцсетям и воронка.
 * Метрики берём из кэша public.post_stats; строки старше часа сначала обновляем из Zernio (ключ - только тут).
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
    const { loadPublishedPosts, loadStatsRows, refreshStaleStats } = await import("./stats.server");
    const db = context.supabase as unknown as SupabaseClient;
    const now = new Date();
    const periodDays = parseStatsPeriod(data.periodDays);

    const allPosts = await loadPublishedPosts(db, now);
    if (!allPosts) return { ok: false, error: "load" };
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { loadSocialAccounts } = await import("./social-accounts.server");
    const { items } = await loadSocialAccounts(admin as unknown as SupabaseClient, context.userId);
    const accounts: StatsAccount[] = items.flatMap((item) =>
      isStatsPlatform(item.platform)
        ? [{ id: item.id, platform: item.platform, username: item.username, primary: item.primary }]
        : [],
    );
    const accountId = data.accountId && accounts.some((acc) => acc.id === data.accountId) ? data.accountId : null;
    const posts = postsForAccount(allPosts, accountId, accounts);
    const ids = [...new Set(posts.map((p) => p.zernioPostId))];
    let rows = (await loadStatsRows(db, ids)) ?? [];

    const { zernioKeyOf } = await import("./zernio-key.server");
    const key = await zernioKeyOf(context.userId);
    if (key && posts.length) {
      try {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const fresh = await refreshStaleStats({
          admin: supabaseAdmin as unknown as SupabaseClient,
          key,
          userId: context.userId,
          posts,
          rows,
          now,
        });
        if (fresh.length) {
          const byKey = new Map(rows.map((r) => [`${r.zernio_post_id}:${r.platform}`, r]));
          for (const r of fresh) byKey.set(`${r.zernio_post_id}:${r.platform}`, r);
          rows = [...byKey.values()];
        }
      } catch (e) {
        console.error("stats refresh failed", e instanceof Error ? e.message : "unknown");
      }
    }

    return { ok: true, accounts, accountId, ...buildStats({ periodDays, now, posts, rows }) };
  });
