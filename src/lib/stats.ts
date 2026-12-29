/**
 * «Статистика» в кабинете: чистые правила без сети и базы.
 * Метрики - накопленные цифры роликов, вышедших за период (просмотры у ролика копятся и после выхода).
 * null везде значит «нет данных», а не ноль: такие места кабинет показывает как «Нет данных».
 */

export const STATS_PERIODS = [7, 30, 90] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];
export const DEFAULT_STATS_PERIOD: StatsPeriod = 7;

/** Кэш метрик в public.post_stats живёт час. */
export const STATS_TTL_MS = 60 * 60 * 1000;

export const STATS_PLATFORMS = ["instagram", "tiktok"] as const;
export type StatsPlatform = (typeof STATS_PLATFORMS)[number];

export type SourceState = "ok" | "pending" | "not_connected" | "unavailable";
/** Состояние источника для кабинета: none - ещё нет опубликованных роликов. */
export type SourceStatus = SourceState | "none";

export type PostStatsRow = {
  zernio_post_id: string;
  platform: string;
  published_at: string | null;
  code_word: string | null;
  views: number | null;
  comments: number | null;
  completion_rate: number | null;
  avg_watch_ms: number | null;
  code_word_comments: number | null;
  analytics_state: string;
  comments_state: string;
  fetched_at: string;
  /** Сохранения и репосты: приходят из аналитики аккаунта, в кэше не хранятся. */
  saves?: number | null;
  shares?: number | null;
};

export type PublishedPost = {
  zernioPostId: string;
  platform: StatsPlatform;
  publishedAt: string;
  /** Аккаунт Zernio (0046). null - старая строка: основной аккаунт сети. */
  accountId?: string | null;
  /** Режим выхода в Instagram, выбранный для этого ролика. */
  feedMode?: "trial" | "feed" | null;
};

/** Аккаунт в переключателе «Статистики». */
export type StatsAccount = { id: string; platform: StatsPlatform; username: string; primary: boolean };

/** Ролики одного аккаунта; null - все аккаунты вместе. Старые строки без аккаунта - у основного. */
export function postsForAccount(
  posts: PublishedPost[],
  accountId: string | null | undefined,
  accounts: StatsAccount[],
): PublishedPost[] {
  if (!accountId) return posts;
  const account = accounts.find((acc) => acc.id === accountId);
  if (!account) return [];
  return posts.filter((post) => {
    if (post.platform !== account.platform) return false;
    if (post.accountId) return post.accountId === account.id;
    return account.primary;
  });
}

export type Pair = { current: number | null; previous: number | null };
export type MetricBlock = { total: Pair; byPlatform: Record<StatsPlatform, Pair> };
export type FunnelStep = number | null;
export type Funnel = {
  views: FunnelStep;
  watched: FunnelStep;
  codeWords: FunnelStep;
  comments: FunnelStep;
};

export type StatsResult = {
  periodDays: StatsPeriod;
  generatedAt: string;
  /** Самое старое обновление среди строк кэша за оба периода. null - кэша нет. */
  syncedAt: string | null;
  sources: { analytics: SourceStatus; comments: SourceStatus };
  posts: MetricBlock;
  views: MetricBlock;
  codeWords: MetricBlock;
  comments: MetricBlock;
  /** Воронка за текущий период: по соцсетям и вместе. */
  funnel: Record<StatsPlatform | "total", Funnel>;
  /** Дополнительные разбивки за текущий период. */
  extra?: StatsExtra;
};

export type StatsGroup = { posts: number; views: number | null; avgViews: number | null };
export type StatsSlotId = "night" | "morning" | "day" | "evening";
export type StatsExtra = {
  saves: number | null;
  shares: number | null;
  /** Среднее время просмотра, взвешенное по просмотрам. */
  avgWatchMs: number | null;
  /** Доля досмотров, взвешенная по просмотрам (0..1). */
  completionRate: number | null;
  /** Просмотры роликов, по которым известны досмотры: знаменатель для шага «Досмотрели». */
  watchedBase: Record<StatsPlatform | "total", number | null>;
  feed: { trial: StatsGroup; feed: StatsGroup; unknown: number };
  slots: Array<StatsGroup & { id: StatsSlotId }>;
  codeWords: Array<{ word: string; posts: number; views: number | null; hits: number | null }>;
};

export function parseStatsPeriod(raw: unknown): StatsPeriod {
  const n = Number(raw);
  return (STATS_PERIODS as readonly number[]).includes(n)
    ? (n as StatsPeriod)
    : DEFAULT_STATS_PERIOD;
}

export function isStatsPlatform(p: string): p is StatsPlatform {
  return (STATS_PLATFORMS as readonly string[]).includes(p);
}

/** Границы текущего и прошлого периода: [from, now) и [prevFrom, from). */
export function periodBounds(days: number, now: Date) {
  const span = days * 24 * 3600 * 1000;
  const to = now.getTime();
  return { from: to - span, prevFrom: to - 2 * span, to };
}

/** Строка кэша устарела или её нет. */
export function isStale(row: Pick<PostStatsRow, "fetched_at"> | undefined, now: Date): boolean {
  if (!row) return true;
  const t = Date.parse(row.fetched_at);
  return !Number.isFinite(t) || now.getTime() - t >= STATS_TTL_MS;
}

/** Изменение к прошлому периоду в процентах. null - сравнивать не с чем. */
export function deltaPercent(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

const CODE_WORD_IN_CAPTION =
  /(?:напиши(?:те)?|пиши(?:те)?|оставь(?:те)?|comment)\s+[«"“„']\s*([\p{L}\p{N}]{1,40})\s*[»"”']/iu;

/** Кодовое слово из опубликованной подписи: «Напиши «ГАЙД» в комментариях» / Comment “GUIDE”. */
export function codeWordFromCaption(caption: string | null | undefined): string {
  const m = (caption ?? "").match(CODE_WORD_IN_CAPTION);
  return m?.[1] ? m[1].toUpperCase() : "";
}

/** Комментарий содержит кодовое слово отдельным словом, без учёта регистра. */
export function commentHasCodeWord(text: string | null | undefined, word: string): boolean {
  const w = word.trim();
  if (!w || !text) return false;
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${esc}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

type Agg = { sum: number; ok: number };
const emptyPair = (): Pair => ({ current: null, previous: null });
const emptyBlock = (): MetricBlock => ({
  total: emptyPair(),
  byPlatform: { instagram: emptyPair(), tiktok: emptyPair() },
});

/** Сводное состояние источника по строкам: хоть одна ok - ok, иначе самое частое. */
export function sourceStatus(states: string[]): SourceStatus {
  if (!states.length) return "none";
  if (states.includes("ok")) return "ok";
  const counts = new Map<string, number>();
  for (const s of states) counts.set(s, (counts.get(s) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  return top === "pending" || top === "not_connected" || top === "unavailable"
    ? top
    : "unavailable";
}

/**
 * Собирает ответ «Статистики» из опубликованных роликов и строк кэша.
 * Метрика за период = сумма по роликам с данными; если роликов нет, а источник подключён, - 0;
 * если ни у одного ролика нет данных - null.
 */
export function buildStats(input: {
  periodDays: StatsPeriod;
  now: Date;
  posts: PublishedPost[];
  rows: PostStatsRow[];
}): StatsResult {
  const { periodDays, now, posts, rows } = input;
  const { from, prevFrom, to } = periodBounds(periodDays, now);
  const rowBy = new Map(rows.map((r) => [`${r.zernio_post_id}:${r.platform}`, r]));
  const inWindow = posts.filter((p) => {
    const t = Date.parse(p.publishedAt);
    return Number.isFinite(t) && t >= prevFrom && t < to;
  });
  const windowRows = inWindow
    .map((p) => rowBy.get(`${p.zernioPostId}:${p.platform}`))
    .filter((r): r is PostStatsRow => Boolean(r));
  const analytics = sourceStatus(rows.map((r) => r.analytics_state));
  const comments = sourceStatus(rows.map((r) => r.comments_state));

  type Key = "views" | "comments" | "codeWords" | "watched" | "posts";
  const acc: Record<"current" | "previous", Record<StatsPlatform, Record<Key, Agg>>> = {
    current: { instagram: blankAgg(), tiktok: blankAgg() },
    previous: { instagram: blankAgg(), tiktok: blankAgg() },
  };
  for (const p of inWindow) {
    const t = Date.parse(p.publishedAt);
    const bucket = acc[t >= from ? "current" : "previous"][p.platform];
    bucket.posts.sum += 1;
    bucket.posts.ok += 1;
    const r = rowBy.get(`${p.zernioPostId}:${p.platform}`);
    if (!r) continue;
    if (r.analytics_state === "ok" && r.views !== null) {
      bucket.views.sum += r.views;
      bucket.views.ok += 1;
      if (r.completion_rate !== null && r.completion_rate > 0) {
        bucket.watched.sum += Math.round(r.views * r.completion_rate);
        bucket.watched.ok += 1;
      }
    }
    // Комментарии: из аналитики, а без неё - сколько прочитали в Inbox (сервер кладёт в то же поле).
    if (r.comments !== null && (r.analytics_state === "ok" || r.comments_state === "ok")) {
      bucket.comments.sum += r.comments;
      bucket.comments.ok += 1;
    }
    // Без кодового слова в подписи вводить нечего: такой ролик даёт честный 0.
    if (r.comments_state === "ok" && r.code_word_comments !== null) {
      bucket.codeWords.sum += r.code_word_comments;
      bucket.codeWords.ok += 1;
    }
  }

  const ready: Record<Key, boolean> = {
    posts: true,
    views: analytics === "ok",
    comments: analytics === "ok" || comments === "ok",
    watched: analytics === "ok",
    codeWords: comments === "ok",
  };
  const value = (a: Agg, key: Key, platformPosts: number): number | null => {
    if (a.ok > 0) return a.sum;
    if (!ready[key]) return null;
    // Источник подключён, но роликов в периоде нет - честный ноль.
    if (platformPosts === 0) return 0;
    return null;
  };
  const block = (key: Exclude<Key, "watched">): MetricBlock => {
    const out = emptyBlock();
    for (const side of ["current", "previous"] as const) {
      let total: number | null = null;
      for (const pl of STATS_PLATFORMS) {
        const v = value(acc[side][pl][key], key, acc[side][pl].posts.sum);
        out.byPlatform[pl][side] = v;
        if (v !== null) total = (total ?? 0) + v;
      }
      out.total[side] = total;
    }
    return out;
  };
  const funnelFor = (pl: StatsPlatform): Funnel => {
    const a = acc.current[pl];
    const n = a.posts.sum;
    return {
      views: value(a.views, "views", n),
      watched: a.watched.ok > 0 ? a.watched.sum : null,
      codeWords: value(a.codeWords, "codeWords", n),
      comments: value(a.comments, "comments", n),
    };
  };
  const ig = funnelFor("instagram");
  const tt = funnelFor("tiktok");
  const sum = (x: FunnelStep, y: FunnelStep) =>
    x === null && y === null ? null : (x ?? 0) + (y ?? 0);
  const synced = windowRows.map((r) => Date.parse(r.fetched_at)).filter(Number.isFinite);

  return {
    periodDays,
    generatedAt: now.toISOString(),
    syncedAt: synced.length ? new Date(Math.min(...synced)).toISOString() : null,
    sources: { analytics, comments },
    posts: block("posts"),
    views: block("views"),
    codeWords: block("codeWords"),
    comments: block("comments"),
    extra: buildStatsExtra(
      inWindow.filter((p) => Date.parse(p.publishedAt) >= from),
      rowBy,
    ),
    funnel: {
      instagram: ig,
      tiktok: tt,
      total: {
        views: sum(ig.views, tt.views),
        // Досмотры отдаёт только TikTok: в сумме - только они, без выдуманных цифр Instagram.
        watched: sum(ig.watched, tt.watched),
        codeWords: sum(ig.codeWords, tt.codeWords),
        comments: sum(ig.comments, tt.comments),
      },
    },
  };
}

function blankAgg() {
  const z = (): Agg => ({ sum: 0, ok: 0 });
  return { views: z(), comments: z(), codeWords: z(), watched: z(), posts: z() };
}

/** Доля шага от предыдущего непустого шага, в процентах. */
export function stepShare(step: FunnelStep, base: FunnelStep): number | null {
  if (step === null || base === null || base === 0) return null;
  return (step / base) * 100;
}

/** Процент без ложного нуля: 0,02%, меньше 0,01% - «<0,01». */
export function formatSharePercent(p: number, lang: "ru" | "en" = "ru"): string {
  const loc = lang === "en" ? "en-US" : "ru-RU";
  if (p <= 0) return "0";
  if (p < 0.01) return `<${(0.01).toLocaleString(loc)}`;
  const digits = p < 1 ? 2 : p < 10 ? 1 : 0;
  return p.toLocaleString(loc, { maximumFractionDigits: digits });
}

/** Слот публикации по московскому времени. */
export function statsSlotOf(iso: string): StatsSlotId {
  const hour = (new Date(iso).getUTCHours() + 3) % 24;
  if (hour < 6) return "night";
  if (hour < 12) return "morning";
  if (hour < 18) return "day";
  return "evening";
}

function buildStatsExtra(posts: PublishedPost[], rowBy: Map<string, PostStatsRow>): StatsExtra {
  type G = { posts: number; views: number; ok: number };
  const g = (): G => ({ posts: 0, views: 0, ok: 0 });
  const add = (x: G, v: number | null) => {
    x.posts += 1;
    if (v !== null) {
      x.views += v;
      x.ok += 1;
    }
  };
  const out = (x: G): StatsGroup => ({
    posts: x.posts,
    views: x.ok ? x.views : null,
    avgViews: x.ok ? Math.round(x.views / x.ok) : null,
  });
  let saves: number | null = null;
  let shares: number | null = null;
  let watchSum = 0;
  let watchW = 0;
  let rateSum = 0;
  const rateW: Record<StatsPlatform, number> = { instagram: 0, tiktok: 0 };
  const trial = g();
  const feed = g();
  let unknown = 0;
  const slots: Record<StatsSlotId, G> = { night: g(), morning: g(), day: g(), evening: g() };
  const words = new Map<string, { posts: number; views: number | null; hits: number | null }>();
  for (const p of posts) {
    const r = rowBy.get(`${p.zernioPostId}:${p.platform}`);
    const ok = r?.analytics_state === "ok";
    const views = ok && r.views !== null ? r.views : null;
    add(slots[statsSlotOf(p.publishedAt)], views);
    if (p.platform === "instagram") {
      if (p.feedMode === "trial") add(trial, views);
      else if (p.feedMode === "feed") add(feed, views);
      else unknown += 1;
    }
    if (!r) continue;
    if (ok) {
      if (typeof r.saves === "number") saves = (saves ?? 0) + r.saves;
      if (typeof r.shares === "number") shares = (shares ?? 0) + r.shares;
      if (views && r.avg_watch_ms && r.avg_watch_ms > 0) {
        watchSum += r.avg_watch_ms * views;
        watchW += views;
      }
      if (views && r.completion_rate && r.completion_rate > 0) {
        rateSum += r.completion_rate * views;
        rateW[p.platform] += views;
      }
    }
    const word = (r.code_word ?? "").trim().toUpperCase();
    if (word) {
      const w = words.get(word) ?? { posts: 0, views: null, hits: null };
      w.posts += 1;
      if (views !== null) w.views = (w.views ?? 0) + views;
      if (r.comments_state === "ok" && r.code_word_comments !== null)
        w.hits = (w.hits ?? 0) + r.code_word_comments;
      words.set(word, w);
    }
  }
  const totalRate = rateW.instagram + rateW.tiktok;
  return {
    saves,
    shares,
    avgWatchMs: watchW ? Math.round(watchSum / watchW) : null,
    completionRate: totalRate ? rateSum / totalRate : null,
    watchedBase: {
      instagram: rateW.instagram || null,
      tiktok: rateW.tiktok || null,
      total: totalRate || null,
    },
    feed: { trial: out(trial), feed: out(feed), unknown },
    slots: (["morning", "day", "evening", "night"] as const)
      .filter((id) => slots[id].posts > 0)
      .map((id) => ({ id, ...out(slots[id]) })),
    codeWords: [...words.entries()]
      .map(([word, w]) => ({ word, ...w }))
      .sort((a, b) => (b.hits ?? -1) - (a.hits ?? -1) || b.posts - a.posts)
      .slice(0, 10),
  };
}
