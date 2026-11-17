/** Статус публикации ролика по сетям (Instagram, TikTok) и разбор ответа Zernio. */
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
};

export type ZernioPlatformEntry = {
  platform?: string;
  status?: string;
  platformPostUrl?: string | null;
  errorMessage?: string | null;
  scheduledFor?: string | null;
  publishedAt?: string | null;
  accountId?: string;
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

export function publicationFromZernio(entry: ZernioPlatformEntry, post: ZernioPost): PlatformPublication | null {
  if (!isPublishNetwork(entry.platform)) return null;
  const status = mapPlatformEntryStatus(entry, post);
  const scheduledFor = entry.scheduledFor ?? post.scheduledFor ?? null;
  return {
    platform: entry.platform,
    status,
    postUrl: status === "published" ? safePostUrl(entry.platformPostUrl) : null,
    error: status === "failed" ? shortPublishError(entry.errorMessage) : null,
    scheduledFor: typeof scheduledFor === "string" ? scheduledFor : null,
    zernioPostId: idOf(post) || null,
  };
}

export function publicationsFromZernioPost(post: ZernioPost): PlatformPublication[] {
  const rows: PlatformPublication[] = [];
  const seen = new Set<PublishNetwork>();
  for (const entry of post.platforms ?? []) {
    const row = publicationFromZernio(entry, post);
    if (!row || seen.has(row.platform)) continue;
    seen.add(row.platform);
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
  const byPlatform = new Map(publications.map((row) => [row.platform, row]));
  return PUBLISH_NETWORKS.filter((network) => {
    if (!connected[network]) return false;
    const row = byPlatform.get(network);
    if (!row) return true;
    return !BLOCKED.has(row.status);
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
  const map = new Map(current.map((row) => [row.platform, row]));
  for (const row of incoming) map.set(row.platform, row);
  return PUBLISH_NETWORKS.map((network) => map.get(network)).filter((row): row is PlatformPublication => Boolean(row));
}

export function isPendingPublishState(status: string): boolean {
  return status === "scheduled" || status === "publishing";
}
