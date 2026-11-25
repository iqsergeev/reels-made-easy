/** Статус публикации ролика по сетям (Instagram, TikTok) и разбор ответа Zernio. */
import { publicationKey, publicationMatchesAccount, type PublishAccount as PublishAccountRef } from "./social-accounts";
import {
  PUBLISH_NETWORKS,
  isPublishNetwork,
  type ConnectedNetworks,
  type PublishNetwork,
} from "./publish-targets";

export const PLATFORM_PUBLISH_STATES = ["none", "scheduled", "publishing", "published", "failed"] as const;
export type PlatformPublishState = (typeof PLATFORM_PUBLISH_STATES)[number];

export type PlatformPublication = {
  platform: PublishNetwork;
  status: PlatformPublishState;
  postUrl?: string | null;
  error?: string | null;
  scheduledFor?: string | null;
  zernioPostId?: string | null;
  publishedAt?: string | null;
  /** Аккаунт Zernio (0046). null/пусто - старая строка: основной аккаунт сети. */
  accountId?: string | null;
};

export type ZernioPlatformEntry = {
  platform?: string;
  status?: string;
  platformPostUrl?: string | null;
  errorMessage?: string | null;
  scheduledFor?: string | null;
  publishedAt?: string | null;
  /** Zernio отдаёт id строкой или объектом аккаунта. */
  accountId?: string | { _id?: string; id?: string } | null;
};

export type ZernioPost = {
  _id?: string;
  id?: string;
  status?: string;
  scheduledFor?: string | null;
  platforms?: ZernioPlatformEntry[];
};

const ERROR_MAX = 160;

export function safePostUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
  } catch {
    /* не ссылка */
  }
  return null;
}

export function shortPublishError(text: unknown): string | null {
  if (typeof text !== "string") return null;
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return null;
  return trimmed.length > ERROR_MAX ? `${trimmed.slice(0, ERROR_MAX - 1)}…` : trimmed;
}

/** Одинаковый слот: сравниваем по миллисекундам, не по строке ISO. */
export function sameScheduledTime(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = a ? Date.parse(a) : NaN;
  const right = b ? Date.parse(b) : NaN;
  return Number.isFinite(left) && left === right;
}

export function zernioAccountId(raw: unknown): string | null {
  const id =
    typeof raw === "string"
      ? raw
      : raw && typeof raw === "object"
        ? String((raw as { _id?: string; id?: string })._id ?? (raw as { id?: string }).id ?? "")
        : "";
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

export type OrphanPostRef = {
  id: string;
  scheduledFor?: string | null;
  platforms?: { accountId?: unknown }[];
};

/**
 * Посты Zernio на этот слот и эти аккаунты, которых нет в нашей базе.
 * Их нужно снять, иначе уйдёт дубль или новая постановка не пройдёт.
 */
export function orphanScheduledPostIds(p: {
  posts: readonly OrphanPostRef[];
  accountIds: ReadonlySet<string>;
  slotTimeMs: number;
  keepPostIds: ReadonlySet<string>;
}): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const post of p.posts) {
    const id = post.id?.trim();
    if (!id || seen.has(id) || p.keepPostIds.has(id)) continue;
    const when = post.scheduledFor ? Date.parse(post.scheduledFor) : NaN;
    if (when !== p.slotTimeMs) continue;
    const onAccount = (post.platforms ?? []).some((plat) => {
      const acc = zernioAccountId(plat.accountId);
      return Boolean(acc && p.accountIds.has(acc));
    });
    if (!onAccount) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/** После снятия поста в Zernio очищать календарь только если API подтвердил удаление или поста уже нет. */
export function canClearAfterZernioCancel(results: readonly ("ok" | "missing" | "rejected")[]): boolean {
  return results.every((result) => result === "ok" || result === "missing");
}

/** Любые будущие посты на этих аккаунтах, которых нет в нашей базе - не только на текущих слотах календаря. */
export function unlinkedScheduledPostIds(p: {
  posts: readonly OrphanPostRef[];
  accountIds: ReadonlySet<string>;
  keepPostIds: ReadonlySet<string>;
  now?: number;
}): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  const now = p.now ?? Date.now();
  for (const post of p.posts) {
    const id = post.id?.trim();
    if (!id || seen.has(id) || p.keepPostIds.has(id)) continue;
    const when = post.scheduledFor ? Date.parse(post.scheduledFor) : NaN;
    if (!Number.isFinite(when) || when <= now) continue;
    const onAccount = (post.platforms ?? []).some((plat) => {
      const acc = zernioAccountId(plat.accountId);
      return Boolean(acc && p.accountIds.has(acc));
    });
    if (!onAccount) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function idOf(post: ZernioPost): string {
  return post._id ?? post.id ?? "";
}

const TERMINAL = new Set(["published", "failed", "cancelled"]);
const IN_FLIGHT = new Set(["pending", "processing", "uploading", "publishing"]);

/** Статус одной сети из записи Zernio и статуса всего поста. */
export function mapPlatformEntryStatus(entry: ZernioPlatformEntry, post: ZernioPost): PlatformPublishState {
  const entryStatus = (entry.status ?? "").toLowerCase();
  if (entryStatus === "published") return "published";
  if (entryStatus === "failed") return "failed";
  if (entryStatus === "cancelled") return "failed";
  const postStatus = (post.status ?? "").toLowerCase();
  if (postStatus === "scheduled") return "scheduled";
  const when = entry.scheduledFor ?? post.scheduledFor;
  if (when && Date.parse(when) > Date.now()) return "scheduled";
  if (postStatus === "publishing" || IN_FLIGHT.has(entryStatus) || entryStatus === "pending") return "publishing";
  if (postStatus === "failed") return "failed";
  if (postStatus === "published") return "published";
  if (!entryStatus && !postStatus) return "publishing";
  if (!TERMINAL.has(entryStatus)) return "publishing";
  return "publishing";
}

function entryAccountId(entry: ZernioPlatformEntry): string | null {
  const raw = entry.accountId;
  const id = typeof raw === "string" ? raw : raw && typeof raw === "object" ? (raw._id ?? raw.id ?? "") : "";
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

export function publicationFromZernio(entry: ZernioPlatformEntry, post: ZernioPost): PlatformPublication | null {
  if (!isPublishNetwork(entry.platform)) return null;
  const status = mapPlatformEntryStatus(entry, post);
  const scheduledFor = entry.scheduledFor ?? post.scheduledFor ?? null;
  return {
    platform: entry.platform,
    status,
    postUrl: status === "published" ? safePostUrl(entry.platformPostUrl) : null,
    error: status === "failed" ? publishErrorCode(entry.errorMessage) : null,
    scheduledFor: typeof scheduledFor === "string" ? scheduledFor : null,
    zernioPostId: idOf(post) || null,
    publishedAt: status === "published" && typeof entry.publishedAt === "string" ? entry.publishedAt : null,
    ...(entryAccountId(entry) ? { accountId: entryAccountId(entry) } : {}),
  };
}

export function publicationsFromZernioPost(post: ZernioPost): PlatformPublication[] {
  const rows: PlatformPublication[] = [];
  const seen = new Set<string>();
  for (const entry of post.platforms ?? []) {
    const row = publicationFromZernio(entry, post);
    if (!row || seen.has(publicationKey(row))) continue;
    seen.add(publicationKey(row));
    rows.push(row);
  }
  return rows;
}

/**
 * Сводный статус строки ролика (колонка publish_status): scheduled, если хоть одна сеть
 * ещё в очереди или уходит; published, если хоть одна уже вышла и ничего не ждёт.
 */
export function aggregatePublishStatus(publications: PlatformPublication[]): "none" | "scheduled" | "published" | "failed" {
  const active = publications.filter((row) => row.status !== "none");
  if (!active.length) return "none";
  if (active.some((row) => row.status === "scheduled" || row.status === "publishing")) return "scheduled";
  if (active.some((row) => row.status === "published")) return "published";
  if (active.some((row) => row.status === "failed")) return "failed";
  return "none";
}

const BLOCKED = new Set<PlatformPublishState>(["scheduled", "publishing", "published"]);

/** Подключённые сети, в которые ещё можно отправить (не уходили или упали с ошибкой). */
export function availablePublishTargets(
  connected: ConnectedNetworks,
  publications: PlatformPublication[] = [],
): PublishNetwork[] {
  return PUBLISH_NETWORKS.filter((network) => {
    if (!connected[network]) return false;
    const rows = publications.filter((row) => row.platform === network);
    if (!rows.length) return true;
    return rows.some((row) => !BLOCKED.has(row.status));
  });
}

export function publishButtonState(
  connected: ConnectedNetworks,
  publications: PlatformPublication[] = [],
): "publish" | "published" | "scheduled" | "hidden" {
  if (availablePublishTargets(connected, publications).length > 0) return "publish";
  const used = publications.filter((row) => row.status !== "none" && connected[row.platform]);
  if (!used.length && !PUBLISH_NETWORKS.some((network) => connected[network])) return "hidden";
  if (used.some((row) => row.status === "scheduled" || row.status === "publishing")) return "scheduled";
  if (used.some((row) => row.status === "published")) return "published";
  return "hidden";
}

export function mergePublications(
  current: PlatformPublication[],
  incoming: PlatformPublication[],
): PlatformPublication[] {
  const map = new Map(current.map((row) => [publicationKey(row), row]));
  for (const row of incoming) map.set(publicationKey(row), row);
  return PUBLISH_NETWORKS.flatMap((network) => [...map.values()].filter((row) => row.platform === network));
}

/** Строки ролика без тех, что пришли заново (по сети и аккаунту), плюс новые. */
export function replacePublications(
  current: PlatformPublication[],
  incoming: PlatformPublication[],
): PlatformPublication[] {
  const keys = new Set(incoming.map(publicationKey));
  return [...current.filter((row) => !keys.has(publicationKey(row))), ...incoming];
}

export function isPendingPublishState(status: string): boolean {
  return status === "scheduled" || status === "publishing";
}


export const PUBLISH_ERROR_CODES = [
  "key",
  "quota",
  "network",
  "music_login",
  "music_track",
  "trial_followers",
  "trial_limit",
  "generic",
] as const;
export type PublishErrorCode = (typeof PUBLISH_ERROR_CODES)[number];

/** Разбор ответа Zernio и сетевых сбоев в короткий код, без сырого текста API. */
export function publishErrorCode(raw: unknown): PublishErrorCode {
  const text = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "";
  const t = text.toLowerCase();
  if (/instagram_audio_requires_facebook_login|audio catalog requires an account connected via facebook/.test(t)) return "music_login";
  if (/track (is |became )?unavailable|audio (is )?unavailable|audio_unavailable|audio_not_found/.test(t)) return "music_track";
  // Пробные ролики: Instagram не пускает аккаунт (мало подписчиков) или исчерпан лимит пробных.
  if (/trial reel (not enough followers|follower requirement)|not enough followers|does not meet the trial reel/.test(t)) return "trial_followers";
  if (/maximum number of trial reels|trial reels? (limit|quota)/.test(t)) return "trial_limit";
  if (/\b401\b|invalid, revoked or expired|unauthorized|api key/.test(t)) return "key";
  if (/\b402\b|\b429\b|payment required|quota|rate limit|plan limit/.test(t)) return "quota";
  if (/network|fetch failed|timeout|aborted|econnreset|enotfound|\b5\d\d\b/.test(t)) return "network";
  return "generic";
}

export function isPublishErrorCode(value: string | null | undefined): value is PublishErrorCode {
  return (PUBLISH_ERROR_CODES as readonly string[]).includes(value ?? "");
}

/** Можно ли поставить отложенный пост: слот в будущем и ролик ещё никуда не уходил. */
export function canAutoScheduleOutput(p: {
  scheduledFor: string | null | undefined;
  publications?: PlatformPublication[];
  publishStatus?: string;
  now?: number;
}): boolean {
  if (p.publishStatus === "scheduled" || p.publishStatus === "published") return false;
  const when = p.scheduledFor ? Date.parse(p.scheduledFor) : NaN;
  if (!Number.isFinite(when) || when <= (p.now ?? Date.now())) return false;
  return !(p.publications ?? []).some((row) => row.status !== "none");
}

/** Посты Zernio, которые нужно снять перед публикацией «сейчас», чтобы не было дубля. */
export function scheduledZernioPostIds(
  publications: PlatformPublication[],
  targets: PublishNetwork[] | PublishAccountRef[],
): string[] {
  const ids = new Set<string>();
  for (const row of publications) {
    const wanted = targets.some((target) =>
      typeof target === "string" ? target === row.platform : publicationMatchesAccount(row, target),
    );
    if (!wanted) continue;
    if ((row.status === "scheduled" || row.status === "publishing") && row.zernioPostId) {
      ids.add(row.zernioPostId);
    }
  }
  return [...ids];
}

/** Текст ошибки на карточке: код или сырой ответ API → понятная фраза, без Zernio/HTTP. */
export function publishErrorMessage(
  raw: string | null | undefined,
  labels: Record<PublishErrorCode, string>,
): string {
  if (!raw?.trim()) return labels.generic;
  if (isPublishErrorCode(raw)) return labels[raw];
  const code = publishErrorCode(raw);
  if (code !== "generic") return labels[code];
  if (/zernio|\/posts|api key|sign failed|fetch |https?:|error:|invalid, revoked/i.test(raw)) return labels.generic;
  return raw;
}

/**
 * Аккаунты, в которые этот ролик ещё можно отправить: не уходил туда или упал с ошибкой.
 * Старые строки без аккаунта относятся к основному аккаунту сети.
 */
export function availableAccountTargets<T extends PublishAccountRef>(
  accounts: T[],
  publications: PlatformPublication[] = [],
): T[] {
  return accounts.filter((account) => {
    const rows = publications.filter((row) => publicationMatchesAccount(row, account));
    return !rows.some((row) => BLOCKED.has(row.status));
  });
}
