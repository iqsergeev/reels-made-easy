/** «Статистика»: чтение опубликованных роликов и обновление кэша метрик из Zernio. Только сервер. */
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  STATS_PERIODS,
  codeWordFromCaption,
  commentHasCodeWord,
  isStale,
  isStatsPlatform,
  type PostStatsRow,
  type PublishedPost,
  type SourceState,
} from "./stats";
import { getPostCommentTexts, getPostDetails, getPostMetrics } from "./zernio.server";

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
    .select("zernio_post_id, platform, published_at, account_id")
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
  for (const r of (data ?? []) as Array<{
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
    });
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
}): Promise<CachedRow[]> {
  const { admin, key, userId, posts, rows, now } = input;
  const rowBy = new Map(rows.map((r) => [`${r.zernio_post_id}:${r.platform}`, r]));
  const byPost = new Map<string, PublishedPost[]>();
  for (const p of posts) byPost.set(p.zernioPostId, [...(byPost.get(p.zernioPostId) ?? []), p]);
  const stale = [...byPost.entries()]
    .filter(([, list]) =>
      list.some((p) => isStale(rowBy.get(`${p.zernioPostId}:${p.platform}`), now)),
    )
    .slice(0, REFRESH_LIMIT);
  if (!stale.length) return [];

  let analyticsBlocked: SourceState | null = null;
  let inboxBlocked: SourceState | null = null;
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

  if (fresh.length) {
    const { error } = await admin.from("post_stats").upsert(
      fresh.map((r) => ({ ...r, user_id: userId })),
      { onConflict: "zernio_post_id,platform" },
    );
    if (error) console.error("stats cache write failed", error.message);
  }
  return fresh;
}
