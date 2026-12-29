/** «Статистика»: чтение опубликованных роликов и обновление кэша метрик из Zernio. Только сервер. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveZernioKey, type ZernioKeySourceFn } from "./zernio-key";
import {
  STATS_PERIODS,
  codeWordFromCaption,
  commentHasCodeWord,
  isStale,
  isStatsPlatform,
  type PostStatsRow,
  type PublishedPost,
  type SourceState,
  type StatsAccount,
  type StatsPlatform,
} from "./stats";
import {
  getPostCommentTexts,
  getPostDetails,
  getPostMetrics,
  listAccountAnalytics,
  zernioMetricsState,
} from "./zernio.server";

const ROW_COLS =
  "zernio_post_id, platform, published_at, code_word, views, comments, completion_rate, avg_watch_ms, code_word_comments, analytics_state, comments_state, fetched_at, platform_post_id, account_id";

export type CachedRow = PostStatsRow & {
  platform_post_id: string | null;
  account_id: string | null;
};

/** Сколько постов Zernio обновляем за одно открытие «Статистики» и сколько запросов параллельно. */
const REFRESH_LIMIT = 24;
const REFRESH_CONCURRENCY = 4;

/**
 * Опубликованные ролики пользователя (Instagram и TikTok) не старше двух самых длинных периодов.
 * db - клиент с правами пользователя: RLS reel_output_publications отдаёт только его ролики.
 */
export async function loadPublishedPosts(
  db: SupabaseClient,
  now: Date,
): Promise<PublishedPost[] | null> {
  const maxDays = Math.max(...STATS_PERIODS) * 2;
  const since = new Date(now.getTime() - maxDays * 24 * 3600 * 1000).toISOString();
  const { data, error } = await db
    .from("reel_output_publications")
    .select("output_id, zernio_post_id, platform, published_at, account_id")
    .eq("status", "published")
    .not("zernio_post_id", "is", null)
    .gte("published_at", since)
    .order("published_at", { ascending: false })
    .limit(1000);
  if (error) {
    console.error("stats publications failed", error.message);
    return null;
  }
  const out: PublishedPost[] = [];
  const igOutputs = ((data ?? []) as Array<{ output_id?: string | null; platform: string }>)
    .filter((r) => r.platform === "instagram" && r.output_id)
    .map((r) => r.output_id as string);
  const modes = await loadFeedModes(db, igOutputs);
  for (const r of (data ?? []) as Array<{
    output_id?: string | null;
    zernio_post_id: string | null;
    platform: string;
    published_at: string | null;
    account_id?: string | null;
  }>) {
    if (!r.zernio_post_id || !r.published_at || !isStatsPlatform(r.platform)) continue;
    out.push({
      zernioPostId: r.zernio_post_id,
      platform: r.platform,
      publishedAt: r.published_at,
      accountId: r.account_id || null,
      ...(r.platform === "instagram" && r.output_id && modes.has(r.output_id)
        ? { feedMode: modes.get(r.output_id)! }
        : {}),
    });
  }
  return out;
}

/** Режим выхода, явно выбранный для ролика. Без своего выбора ролик не относим ни к одной группе. */
async function loadFeedModes(db: SupabaseClient, ids: string[]): Promise<Map<string, "trial" | "feed">> {
  const out = new Map<string, "trial" | "feed">();
  if (!ids.length) return out;
  try {
    const { loadVideoOptions } = await import("./video-options.server");
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await db
        .from("reel_batch_outputs")
        .select("id, batch_id, sequence")
        .in("id", ids.slice(i, i + 200));
      if (error || !data?.length) continue;
      const options = await loadVideoOptions(
        db,
        data as Array<{ id: string; batch_id: string; sequence: number | null }>,
      );
      for (const [id, o] of options) {
        if (o?.mode === "trial") out.set(id, "trial");
        else if (o?.mode) out.set(id, "feed");
      }
    }
  } catch (e) {
    console.error("stats feed modes failed", e instanceof Error ? e.message : "unknown");
  }
  return out;
}

/** Строки кэша. db - клиент пользователя (RLS: только свои строки). */
export async function loadStatsRows(
  db: SupabaseClient,
  postIds: string[],
): Promise<CachedRow[] | null> {
  if (!postIds.length) return [];
  const { data, error } = await db
    .from("post_stats")
    .select(ROW_COLS)
    .in("zernio_post_id", postIds);
  if (error) {
    console.error("stats cache read failed", error.message);
    return null;
  }
  return (data ?? []) as CachedRow[];
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  const run = async () => {
    while (i < items.length) {
      const item = items[i++]!;
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
}

/**
 * Обновляет строки кэша для постов, у которых строка старше часа или её нет (новые - первыми).
 * Если Zernio ответил, что пакет не подключён, дальше этот источник в этом проходе не дёргаем.
 * Возвращает новые строки (их же пишет в public.post_stats).
 */
export async function refreshStaleStats(input: {
  admin: SupabaseClient;
  key: string;
  userId: string;
  posts: PublishedPost[];
  rows: CachedRow[];
  now: Date;
  /**
   * Общее состояние на весь проход сборщика по всем пользователям: если источник ответил
   * «не подключён», остальных пользователей в этом проходе по нему не дёргаем.
   */
  blocked?: StatsBlocked;
}): Promise<CachedRow[]> {
  const { admin, key, userId, posts, rows, now } = input;
  const shared = input.blocked;
  const rowBy = new Map(rows.map((r) => [`${r.zernio_post_id}:${r.platform}`, r]));
  const byPost = new Map<string, PublishedPost[]>();
  for (const p of posts) byPost.set(p.zernioPostId, [...(byPost.get(p.zernioPostId) ?? []), p]);
  const stale = [...byPost.entries()]
    .filter(([, list]) =>
      list.some((p) => isStale(rowBy.get(`${p.zernioPostId}:${p.platform}`), now)),
    )
    .slice(0, REFRESH_LIMIT);
  if (!stale.length) return [];

  let analyticsBlocked: SourceState | null = shared?.analytics ?? null;
  let inboxBlocked: SourceState | null = shared?.inbox ?? null;
  const fresh: CachedRow[] = [];

  await pool(stale, REFRESH_CONCURRENCY, async ([postId, list]) => {
    const known = list.map((p) => rowBy.get(`${postId}:${p.platform}`));
    const needDetails = known.some((r) => !r || !r.platform_post_id || !r.account_id);
    const details = needDetails ? await getPostDetails(key, postId).catch(() => null) : null;
    const codeWord = details ? codeWordFromCaption(details.content) : null;

    const metrics = analyticsBlocked
      ? { state: analyticsBlocked, byPlatform: new Map() }
      : await getPostMetrics(key, postId);
    if (metrics.state === "not_connected") analyticsBlocked = "not_connected";

    for (const p of list) {
      const prev = rowBy.get(`${postId}:${p.platform}`);
      const fromDetails = details?.platforms.find((x) => x.platform === p.platform);
      const platformPostId = fromDetails?.platformPostId || prev?.platform_post_id || null;
      const accountId = fromDetails?.accountId || prev?.account_id || null;
      const word = codeWord ?? prev?.code_word ?? "";
      const m = metrics.byPlatform.get(p.platform) ?? null;

      let commentsState: SourceState = "unavailable";
      let codeWordComments: number | null = null;
      let inboxCount: number | null = null;
      if (inboxBlocked) commentsState = inboxBlocked;
      else if (platformPostId && accountId) {
        const res = await getPostCommentTexts(key, platformPostId, accountId);
        commentsState = res.state;
        if (res.state === "not_connected") inboxBlocked = "not_connected";
        if (res.state === "ok") {
          inboxCount = res.texts.length;
          codeWordComments = word ? res.texts.filter((t) => commentHasCodeWord(t, word)).length : 0;
        }
      }
      const analyticsOk = metrics.state === "ok" && m !== null;
      fresh.push({
        zernio_post_id: postId,
        platform: p.platform,
        published_at: p.publishedAt,
        platform_post_id: platformPostId,
        account_id: accountId,
        code_word: word || null,
        views: analyticsOk ? m.views : null,
        comments: analyticsOk && m.comments !== null ? m.comments : inboxCount,
        completion_rate: analyticsOk ? m.completionRate : null,
        avg_watch_ms: analyticsOk ? m.avgWatchMs : null,
        code_word_comments: codeWordComments,
        analytics_state: metrics.state === "ok" && !m ? "pending" : metrics.state,
        comments_state: commentsState,
        fetched_at: now.toISOString(),
      });
    }
  });

  if (shared) {
    shared.analytics = analyticsBlocked;
    shared.inbox = inboxBlocked;
  }
  if (fresh.length) {
    const { error } = await admin.from("post_stats").upsert(
      fresh.map((r) => ({ ...r, user_id: userId })),
      { onConflict: "zernio_post_id,platform" },
    );
    if (error) console.error("stats cache write failed", error.message);
  }
  return fresh;
}

export type StatsBlocked = { analytics: SourceState | null; inbox: SourceState | null };

/** Сколько пользователей и времени сборщик тратит за один проход воркера. */
const COLLECT_MAX_USERS = 50;
const COLLECT_BUDGET_MS = 20_000;
const IN_CHUNK = 200;

function chunks<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export type CollectStatsReport = {
  users: number;
  refreshed: number;
  skippedUsers: number;
  analytics: SourceState | "ok" | null;
  inbox: SourceState | "ok" | null;
};

/**
 * Фоновый сборщик «Статистики» (раз в час): воркер дёргает /api/public/worker/autopilot-refill
 * каждые ~20 минут, а здесь обновляются только строки кэша старше часа - так цифры
 * у каждого ролика освежаются примерно раз в час, даже если пользователь не открывает раздел.
 * admin - service-role клиент (только сервер); ключ Zernio не покидает сайт.
 */
export async function collectAllStats(input: {
  admin: SupabaseClient;
  key: string | undefined | ZernioKeySourceFn;
  now?: Date;
}): Promise<CollectStatsReport> {
  const { admin, key: keySource } = input;
  const now = input.now ?? new Date();
  const started = Date.now();
  const report: CollectStatsReport = { users: 0, refreshed: 0, skippedUsers: 0, analytics: null, inbox: null };
  if (!keySource) return report;

  const maxDays = Math.max(...STATS_PERIODS) * 2;
  const since = new Date(now.getTime() - maxDays * 24 * 3600 * 1000).toISOString();
  const { data: pubs, error } = await admin
    .from("reel_output_publications")
    .select("output_id, zernio_post_id, platform, published_at, account_id")
    .eq("status", "published")
    .not("zernio_post_id", "is", null)
    .gte("published_at", since)
    .order("published_at", { ascending: false })
    .limit(5000);
  if (error) {
    console.error("stats collect publications failed", error.message);
    return report;
  }
  const list = ((pubs ?? []) as Array<{
    output_id: string;
    zernio_post_id: string | null;
    platform: string;
    published_at: string | null;
    account_id: string | null;
  }>).filter((r) => r.zernio_post_id && r.published_at && isStatsPlatform(r.platform));
  if (!list.length) return report;

  // Чей ролик: публикация -> ролик партии -> партия -> пользователь.
  const outputIds = [...new Set(list.map((r) => r.output_id))];
  const batchOf = new Map<string, string>();
  for (const part of chunks(outputIds, IN_CHUNK)) {
    const { data } = await admin.from("reel_batch_outputs").select("id, batch_id").in("id", part);
    for (const o of (data ?? []) as Array<{ id: string; batch_id: string }>) batchOf.set(o.id, o.batch_id);
  }
  const batchIds = [...new Set(batchOf.values())];
  const userOf = new Map<string, string>();
  for (const part of chunks(batchIds, IN_CHUNK)) {
    const { data } = await admin.from("reel_batches").select("id, user_id").in("id", part);
    for (const b of (data ?? []) as Array<{ id: string; user_id: string }>) userOf.set(b.id, b.user_id);
  }
  const byUser = new Map<string, PublishedPost[]>();
  for (const r of list) {
    const batch = batchOf.get(r.output_id);
    const userId = batch ? userOf.get(batch) : undefined;
    if (!userId) continue;
    const post: PublishedPost = {
      zernioPostId: r.zernio_post_id!,
      platform: r.platform as PublishedPost["platform"],
      publishedAt: r.published_at!,
      accountId: r.account_id || null,
    };
    byUser.set(userId, [...(byUser.get(userId) ?? []), post]);
  }

  const blocked: StatsBlocked = { analytics: null, inbox: null };
  for (const [userId, posts] of byUser) {
    if (report.users >= COLLECT_MAX_USERS || Date.now() - started > COLLECT_BUDGET_MS) {
      report.skippedUsers += 1;
      continue;
    }
    report.users += 1;
    const ids = [...new Set(posts.map((p) => p.zernioPostId))];
    const rows: CachedRow[] = [];
    for (const part of chunks(ids, IN_CHUNK)) {
      const { data } = await admin.from("post_stats").select(ROW_COLS).in("zernio_post_id", part);
      rows.push(...((data ?? []) as CachedRow[]));
    }
    try {
      const key = await resolveZernioKey(keySource, userId);
      if (!key) {
        report.skippedUsers += 1;
        continue;
      }
      const fresh = await refreshStaleStats({ admin, key, userId, posts, rows, now, blocked });
      report.refreshed += fresh.length;
      for (const r of fresh) {
        if (r.analytics_state === "ok") report.analytics = "ok";
        if (r.comments_state === "ok") report.inbox = "ok";
      }
    } catch (e) {
      console.error("stats collect user failed", e instanceof Error ? e.message.slice(0, 120) : "unknown");
    }
  }
  report.analytics = report.analytics ?? blocked.analytics;
  report.inbox = report.inbox ?? blocked.inbox;
  return report;
}

export type AccountAnalyticsPost = {
  /** Стабильный ключ поста (zernioPostId, иначе platformPostId). */
  id: string;
  zernioPostId: string | null;
  platformPostId: string | null;
  platform: StatsPlatform;
  accountId: string;
  publishedAt: string;
  views: number | null;
  comments: number | null;
  completionRate: number | null;
  avgWatchMs: number | null;
  codeWord: string | null;
  saves?: number | null;
  shares?: number | null;
};

const ACCOUNT_ANALYTICS_MAX_PAGES = 4;
const ACCOUNT_ANALYTICS_PAGE_LIMIT = 50;

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

function isStoryPost(raw: Record<string, unknown>, pa?: Record<string, unknown>): boolean {
  const urls = [str(pa?.["platformPostUrl"]), str(raw["platformPostUrl"])].filter(Boolean);
  if (urls.some((u) => /\/stories\//i.test(u))) return true;
  const types = [
    str(raw["mediaType"]),
    str(raw["postType"]),
    str(raw["contentType"]),
    str(raw["type"]),
    str(pa?.["mediaType"]),
    str(pa?.["postType"]),
  ]
    .filter(Boolean)
    .map((s) => s.toLowerCase());
  return types.some((t) => t.includes("story") || t.includes("stories"));
}

/**
 * Разбирает посты аккаунта из ответа GET /v1/analytics?accountId= (Instagram / TikTok).
 * Истории пропускаем; ролики, карусели и обычные посты сохраняем с метриками и кодовым словом.
 */
export function parseAccountAnalyticsPosts(
  body: unknown,
  account: Pick<StatsAccount, "id" | "platform">,
): AccountAnalyticsPost[] {
  const posts = (body as { posts?: unknown } | null)?.posts;
  if (!Array.isArray(posts)) return [];
  const out: AccountAnalyticsPost[] = [];
  const seen = new Set<string>();

  for (const raw of posts as Array<Record<string, unknown>>) {
    if (!raw || typeof raw !== "object") continue;
    const platforms = Array.isArray(raw["platformAnalytics"])
      ? (raw["platformAnalytics"] as Array<Record<string, unknown>>)
      : [];
    const pa = platforms.find((p) => str(p["platform"]) === account.platform);
    const rawPlatform = str(raw["platform"]);
    const resolvedPlatform = rawPlatform || (pa ? account.platform : account.platform);
    if (!isStatsPlatform(resolvedPlatform) || resolvedPlatform !== account.platform) continue;
    if (isStoryPost(raw, pa)) continue;

    const publishedRaw = str(raw["publishedAt"]) || str(pa?.["publishedAt"]);
    const publishedMs = Date.parse(publishedRaw);
    if (!publishedRaw || !Number.isFinite(publishedMs)) continue;

    const zernioPostId = str(raw["postId"]) || str(raw["_id"]) || str(raw["id"]) || null;
    const platformPostId = str(pa?.["platformPostId"]) || str(raw["platformPostId"]) || null;
    const id = zernioPostId || platformPostId;
    if (!id) continue;

    const dedupZ = zernioPostId ? `z:${resolvedPlatform}:${zernioPostId}` : null;
    const dedupP = platformPostId ? `p:${resolvedPlatform}:${platformPostId}` : null;
    if ((dedupZ && seen.has(dedupZ)) || (dedupP && seen.has(dedupP))) continue;
    if (dedupZ) seen.add(dedupZ);
    if (dedupP) seen.add(dedupP);

    const a = ((pa?.["analytics"] as Record<string, unknown> | undefined) ??
      (raw["analytics"] as Record<string, unknown> | undefined) ??
      {}) as Record<string, unknown>;
    const rawRate = num(a["completionRate"]);
    const completionRate =
      rawRate !== null && rawRate > 0 && rawRate <= 1
        ? rawRate
        : rawRate !== null && rawRate > 1 && rawRate <= 100
          ? rawRate / 100
          : null;
    const avgWatch = num(a["igReelsAvgWatchTime"]) ?? num(a["avgWatchTime"]);
    const codeWord = codeWordFromCaption(str(raw["content"])) || null;

    out.push({
      id,
      zernioPostId,
      platformPostId,
      platform: resolvedPlatform,
      accountId: account.id,
      publishedAt: new Date(publishedMs).toISOString(),
      views: num(a["views"]) ?? num(a["impressions"]),
      comments: num(a["comments"]),
      completionRate,
      avgWatchMs: avgWatch && avgWatch > 0 ? avgWatch : null,
      codeWord,
      saves: num(a["saves"]) ?? num(a["saved"]),
      shares: num(a["shares"]),
    });
  }
  return out;
}

/**
 * Подтягивает все посты подключённых аккаунтов за выбранное окно из GET /v1/analytics?accountId=.
 * Ошибки и 402/202 обрабатываются без падения экрана «Статистики».
 */
export async function loadAccountAnalyticsPosts(input: {
  key: string;
  accounts: StatsAccount[];
  fromDate: string;
  maxPages?: number;
  listFn?: typeof listAccountAnalytics;
}): Promise<{ posts: AccountAnalyticsPost[]; states: SourceState[] }> {
  const { key, accounts, fromDate } = input;
  const maxPages = input.maxPages ?? ACCOUNT_ANALYTICS_MAX_PAGES;
  const listFn = input.listFn ?? listAccountAnalytics;
  const posts: AccountAnalyticsPost[] = [];
  const states: SourceState[] = [];
  let blocked: SourceState | null = null;

  for (const account of accounts) {
    if (blocked) {
      states.push(blocked);
      continue;
    }
    for (let page = 1; page <= maxPages; page++) {
      let res: { status: number; body: Record<string, unknown> };
      try {
        res = await listFn(key, account.id, {
          page,
          limit: ACCOUNT_ANALYTICS_PAGE_LIMIT,
          fromDate,
        });
      } catch {
        if (page === 1) states.push("unavailable");
        break;
      }
      const state = zernioMetricsState(res.status, res.body);
      if (state !== "ok") {
        if (page === 1) states.push(state);
        if (state === "not_connected") blocked = "not_connected";
        break;
      }
      if (page === 1) states.push("ok");
      const batch = parseAccountAnalyticsPosts(res.body, account);
      posts.push(...batch);
      const pages = Number((res.body["pagination"] as { pages?: unknown } | undefined)?.pages ?? 1);
      if (!Number.isFinite(pages) || page >= pages || batch.length === 0) break;
    }
  }
  return { posts, states };
}

/**
 * Объединяет публикации из reel_output_publications (и кэш post_stats) с постами аккаунта из Zernio Analytics.
 * Дедупликация идёт по zernioPostId и platformPostId в рамках платформы, чтобы пост не считался дважды.
 */
export function mergeAccountAnalyticsPosts(input: {
  localPosts: PublishedPost[];
  localRows: CachedRow[];
  accountPosts: AccountAnalyticsPost[];
  now: Date;
}): { posts: PublishedPost[]; rows: CachedRow[] } {
  const { localPosts, localRows, accountPosts, now } = input;
  const mergedPosts: PublishedPost[] = [...localPosts];
  const rowByKey = new Map<string, CachedRow>(
    localRows.map((r) => [`${r.zernio_post_id}:${r.platform}`, { ...r }]),
  );

  const localZernioKeys = new Set<string>(
    localPosts.map((p) => `${p.zernioPostId}:${p.platform}`),
  );
  const localByPlatformPost = new Map<string, string>();
  for (const r of localRows) {
    if (r.platform_post_id) {
      localByPlatformPost.set(`${r.platform_post_id}:${r.platform}`, `${r.zernio_post_id}:${r.platform}`);
    }
  }

  const seenExternal = new Set<string>();
  const fetchedAt = now.toISOString();

  for (const ap of accountPosts) {
    let matchedLocalKey: string | null = null;
    if (ap.zernioPostId && localZernioKeys.has(`${ap.zernioPostId}:${ap.platform}`)) {
      matchedLocalKey = `${ap.zernioPostId}:${ap.platform}`;
    } else if (ap.platformPostId && localByPlatformPost.has(`${ap.platformPostId}:${ap.platform}`)) {
      matchedLocalKey = localByPlatformPost.get(`${ap.platformPostId}:${ap.platform}`)!;
    }

    if (matchedLocalKey) {
      const existing = rowByKey.get(matchedLocalKey);
      const localZernioId = matchedLocalKey.slice(0, matchedLocalKey.lastIndexOf(":"));
      if (!existing) {
        rowByKey.set(matchedLocalKey, {
          zernio_post_id: localZernioId,
          platform: ap.platform,
          published_at: ap.publishedAt,
          platform_post_id: ap.platformPostId,
          account_id: ap.accountId,
          code_word: ap.codeWord,
          views: ap.views,
          comments: ap.comments,
          completion_rate: ap.completionRate,
          avg_watch_ms: ap.avgWatchMs,
          code_word_comments: null,
          analytics_state: "ok",
          comments_state: "unavailable",
          fetched_at: fetchedAt,
        });
      } else if (existing.analytics_state !== "ok" || (existing.views === null && ap.views !== null)) {
        rowByKey.set(matchedLocalKey, {
          ...existing,
          platform_post_id: existing.platform_post_id ?? ap.platformPostId,
          account_id: existing.account_id ?? ap.accountId,
          code_word: existing.code_word ?? ap.codeWord,
          views: existing.views ?? ap.views,
          comments: existing.comments ?? ap.comments,
          completion_rate: existing.completion_rate ?? ap.completionRate,
          avg_watch_ms: existing.avg_watch_ms ?? ap.avgWatchMs,
          analytics_state: "ok",
          fetched_at: existing.fetched_at || fetchedAt,
        });
      }
      continue;
    }

    const extZ = ap.zernioPostId ? `z:${ap.platform}:${ap.zernioPostId}` : null;
    const extP = ap.platformPostId ? `p:${ap.platform}:${ap.platformPostId}` : null;
    if ((extZ && seenExternal.has(extZ)) || (extP && seenExternal.has(extP))) continue;
    if (extZ) seenExternal.add(extZ);
    if (extP) seenExternal.add(extP);

    mergedPosts.push({
      zernioPostId: ap.id,
      platform: ap.platform,
      publishedAt: ap.publishedAt,
      accountId: ap.accountId,
    });
    rowByKey.set(`${ap.id}:${ap.platform}`, {
      zernio_post_id: ap.id,
      platform: ap.platform,
      published_at: ap.publishedAt,
      platform_post_id: ap.platformPostId,
      account_id: ap.accountId,
      code_word: ap.codeWord,
      views: ap.views,
      comments: ap.comments,
      completion_rate: ap.completionRate,
      avg_watch_ms: ap.avgWatchMs,
      code_word_comments: null,
      analytics_state: "ok",
      comments_state: "unavailable",
      fetched_at: fetchedAt,
    });
  }

  // Сохранения и репосты есть только в аналитике аккаунта: добавляем их в память к уже собранным строкам.
  for (const ap of accountPosts) {
    const keys = [
      ap.zernioPostId ? `${ap.zernioPostId}:${ap.platform}` : null,
      ap.platformPostId ? localByPlatformPost.get(`${ap.platformPostId}:${ap.platform}`) : null,
      `${ap.id}:${ap.platform}`,
    ];
    const key = keys.find((k): k is string => Boolean(k && rowByKey.has(k)));
    if (!key) continue;
    const row = rowByKey.get(key)!;
    rowByKey.set(key, {
      ...row,
      saves: row.saves ?? ap.saves ?? null,
      shares: row.shares ?? ap.shares ?? null,
      avg_watch_ms: row.avg_watch_ms ?? ap.avgWatchMs,
      code_word: row.code_word || ap.codeWord,
    });
  }

  return { posts: mergedPosts, rows: [...rowByKey.values()] };
}
