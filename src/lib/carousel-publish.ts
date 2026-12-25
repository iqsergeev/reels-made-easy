/**
 * Состояние публикации карусели в generated_content.params (без миграции БД).
 * Чистые типы и хелперы - используются и на клиенте, и на сервере.
 */
import { GENERATED_PLAN_KEY, generatedPlannedAt } from "./mediaplan-send";
import { PUBLISH_NETWORKS, type PublishNetwork } from "./publish-targets";
export type SerializableParams = Record<string, string | number | boolean | string[]>;

// Instagram принимает до 20 слайдов в карусели, у нас максимум карусели - 12 (SLIDES_MAX).
export const CAROUSEL_MAX_PUBLISH_SLIDES = 12;

export type CarouselPublishStatus =
  | "none"
  | "scheduled"
  | "publishing"
  | "published"
  | "partial"
  | "failed";

export type CarouselPublicationEntry = {
  platform: PublishNetwork;
  accountId: string;
  username?: string | null;
  status: "scheduled" | "publishing" | "published" | "failed";
  zernioPostId?: string | null;
  platformPostUrl?: string | null;
  scheduledFor?: string | null;
  publishedAt?: string | null;
  error?: string | null;
};

export type CarouselPublishMeta = {
  status: CarouselPublishStatus;
  zernioPostId: string | null;
  caption: string | null;
  scheduledFor: string | null;
  publishedAt: string | null;
  error: string | null;
  platforms: PublishNetwork[];
  accountIds: string[];
  publications: CarouselPublicationEntry[];
  slidePaths: string[];
  autopublish: boolean;
};

export type CarouselPublishAccountOption = {
  id: string;
  platform: PublishNetwork;
  username: string;
  primary: boolean;
  autopilot: boolean;
  covered: boolean;
};

const VALID_STATUSES = new Set<CarouselPublishStatus>([
  "none",
  "scheduled",
  "publishing",
  "published",
  "partial",
  "failed",
]);

function isNetwork(v: unknown): v is PublishNetwork {
  return typeof v === "string" && (PUBLISH_NETWORKS as readonly string[]).includes(v);
}

function parseEntry(raw: unknown): CarouselPublicationEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isNetwork(r["platform"]) || typeof r["accountId"] !== "string" || !r["accountId"]) return null;
  const st = r["status"];
  const status: CarouselPublicationEntry["status"] =
    st === "published" || st === "failed" || st === "publishing" || st === "scheduled"
      ? st
      : "scheduled";
  return {
    platform: r["platform"],
    accountId: r["accountId"],
    username: typeof r["username"] === "string" ? r["username"] : null,
    status,
    zernioPostId: typeof r["zernioPostId"] === "string" ? r["zernioPostId"] : null,
    platformPostUrl: typeof r["platformPostUrl"] === "string" ? r["platformPostUrl"] : null,
    scheduledFor: typeof r["scheduledFor"] === "string" ? r["scheduledFor"] : null,
    publishedAt: typeof r["publishedAt"] === "string" ? r["publishedAt"] : null,
    error: typeof r["error"] === "string" ? r["error"] : null,
  };
}

export function readCarouselPublishMeta(params: Record<string, unknown> | null | undefined): CarouselPublishMeta {
  const p = params ?? {};
  const rawStatus = typeof p["publish_status"] === "string" ? p["publish_status"] : "none";
  const status: CarouselPublishStatus = VALID_STATUSES.has(rawStatus as CarouselPublishStatus)
    ? (rawStatus as CarouselPublishStatus)
    : "none";
  const zernioPostId = typeof p["zernio_post_id"] === "string" && p["zernio_post_id"] ? p["zernio_post_id"] : null;
  const caption = typeof p["publish_caption"] === "string" ? p["publish_caption"] : null;
  const scheduledFor = generatedPlannedAt(p);
  const publishedAt = typeof p["published_at"] === "string" && p["published_at"] ? p["published_at"] : null;
  const error = typeof p["publish_error"] === "string" && p["publish_error"] ? p["publish_error"] : null;
  const platforms = Array.isArray(p["publish_platforms"])
    ? (p["publish_platforms"] as unknown[]).filter(isNetwork)
    : [];
  const accountIds = Array.isArray(p["publish_account_ids"])
    ? (p["publish_account_ids"] as unknown[]).filter((x): x is string => typeof x === "string" && x.length > 0)
    : [];
  let publications: CarouselPublicationEntry[] = [];
  if (Array.isArray(p["publish_publications"])) {
    publications = (p["publish_publications"] as unknown[]).map(parseEntry).filter((x): x is CarouselPublicationEntry => x !== null);
  } else if (typeof p["publish_publications"] === "string") {
    try {
      const parsed = JSON.parse(p["publish_publications"]) as unknown;
      if (Array.isArray(parsed)) {
        publications = parsed.map(parseEntry).filter((x): x is CarouselPublicationEntry => x !== null);
      }
    } catch {
      publications = [];
    }
  }
  const slidePaths = Array.isArray(p["published_slide_paths"])
    ? (p["published_slide_paths"] as unknown[]).filter((x): x is string => typeof x === "string" && x.length > 0)
    : [];
  const autopublish = p["carousel_autopublish"] === true;

  return {
    status,
    zernioPostId,
    caption,
    scheduledFor,
    publishedAt,
    error,
    platforms,
    accountIds,
    publications,
    slidePaths,
    autopublish,
  };
}

export function writeCarouselPublishMeta(
  baseParams: Record<string, unknown>,
  patch: Partial<CarouselPublishMeta>,
): SerializableParams {
  const next: Record<string, unknown> = { ...baseParams };
  if (patch.status !== undefined) next["publish_status"] = patch.status;
  if (patch.zernioPostId !== undefined) {
    if (patch.zernioPostId) next["zernio_post_id"] = patch.zernioPostId;
    else delete next["zernio_post_id"];
  }
  if (patch.caption !== undefined) {
    if (patch.caption !== null) next["publish_caption"] = patch.caption;
    else delete next["publish_caption"];
  }
  if (patch.scheduledFor !== undefined) {
    if (patch.scheduledFor) next[GENERATED_PLAN_KEY] = patch.scheduledFor;
    else delete next[GENERATED_PLAN_KEY];
  }
  if (patch.publishedAt !== undefined) {
    if (patch.publishedAt) next["published_at"] = patch.publishedAt;
    else delete next["published_at"];
  }
  if (patch.error !== undefined) {
    if (patch.error) next["publish_error"] = patch.error;
    else delete next["publish_error"];
  }
  if (patch.platforms !== undefined) next["publish_platforms"] = patch.platforms;
  if (patch.accountIds !== undefined) next["publish_account_ids"] = patch.accountIds;
  if (patch.publications !== undefined) {
    // Храним JSON-строкой, чтобы ContentParams оставался плоским и совместимым с сериализацией.
    next["publish_publications"] = JSON.stringify(patch.publications);
  }
  if (patch.slidePaths !== undefined) next["published_slide_paths"] = patch.slidePaths;
  if (patch.autopublish !== undefined) next["carousel_autopublish"] = patch.autopublish;
  return next as SerializableParams;
}

export function summarizeCarouselPublishStatus(
  entries: readonly CarouselPublicationEntry[],
): CarouselPublishStatus {
  if (!entries.length) return "none";
  const published = entries.filter((e) => e.status === "published").length;
  const failed = entries.filter((e) => e.status === "failed").length;
  const publishing = entries.filter((e) => e.status === "publishing").length;
  const scheduled = entries.filter((e) => e.status === "scheduled").length;

  if (published === entries.length) return "published";
  if (published > 0 && failed > 0) return "partial";
  if (published > 0 && (publishing > 0 || scheduled > 0)) return "publishing";
  if (publishing > 0) return "publishing";
  if (scheduled > 0 && failed === 0) return "scheduled";
  if (scheduled > 0 && failed > 0) return "partial";
  if (failed === entries.length) return "failed";
  return "none";
}

export function carouselPublishStatusLabel(status: CarouselPublishStatus, locale: string): string {
  const en = locale.startsWith("en");
  switch (status) {
    case "scheduled":
      return en ? "Scheduled" : "В плане";
    case "publishing":
      return en ? "Publishing" : "Публикуется";
    case "published":
      return en ? "Published" : "Опубликовано";
    case "partial":
      return en ? "Partially published" : "Опубликовано частично";
    case "failed":
      return en ? "Publish error" : "Ошибка публикации";
    default:
      return en ? "Not published" : "Не опубликовано";
  }
}

export function networkDisplayName(platform: PublishNetwork): string {
  if (platform === "instagram") return "Instagram";
  if (platform === "tiktok") return "TikTok";
  return "Facebook";
}
