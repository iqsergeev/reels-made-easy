import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { GeneratedItem } from "@/lib/content.functions";
import { generatedPlannedAt } from "@/lib/mediaplan-send";
import { parseDoc } from "@/lib/carousel";
import { readCarouselPublishMeta } from "@/lib/carousel-publish";
import type { PlatformPublication } from "@/lib/publish-status";
import { generatedCaption, isGeneratedReelKind } from "@/lib/generated-caption";

export const GENERATED_ITEM_ID_PREFIX = "gen:";

/** Элемент расписания Медиаплана: обычный ролик автопилота или запланированный контент из «Моего контента». */
export type MediaplanCalendarItem = CabinetCalendarItem & {
  generated?: GeneratedItem;
};

/** Убирает ведущий маркер списка («- », «• ») из промпта для аккуратной подписи в карточке. */
export function cleanGeneratedTitle(raw: string): string {
  const trimmed = raw.trim();
  const cleaned = trimmed.replace(/^[-•–—\s]+/, "").trim();
  return cleaned || trimmed;
}

/** Преобразует запланированный элемент generated_content (params.mediaplan_at) в слот Медиаплана. */
export function generatedToCalendarItem(g: GeneratedItem): MediaplanCalendarItem | null {
  if (g.hidden) return null;
  const at = generatedPlannedAt(g.params);
  if (!at) return null;

  const doc = g.kind === "carousel" ? parseDoc(g.params["carousel"]) : null;
  const rawTitle = doc?.slides[0]?.title || g.prompt || "";
  const title = cleanGeneratedTitle(rawTitle);
  const pubMeta = doc ? readCarouselPublishMeta(g.params) : null;

  let publishStatus = "";
  if (pubMeta) {
    if (pubMeta.status === "published" || pubMeta.status === "partial") publishStatus = "published";
    else if (pubMeta.status === "scheduled" || pubMeta.status === "publishing") publishStatus = "scheduled";
    else if (pubMeta.status === "failed") publishStatus = "failed";
  }

  let publications: PlatformPublication[] | undefined;
  if (pubMeta?.publications.length) {
    publications = pubMeta.publications.map((p) => ({
      platform: p.platform,
      status: p.status,
      accountId: p.accountId,
      ...(p.zernioPostId ? { zernioPostId: p.zernioPostId } : {}),
      ...(p.platformPostUrl ? { postUrl: p.platformPostUrl } : {}),
      ...(p.scheduledFor ? { scheduledFor: p.scheduledFor } : {}),
      ...(p.publishedAt ? { publishedAt: p.publishedAt } : {}),
      ...(p.error ? { error: p.error } : {}),
    }));
  } else if (pubMeta?.platforms.length && pubMeta.status !== "none") {
    const mappedStatus: PlatformPublication["status"] =
      pubMeta.status === "published" || pubMeta.status === "partial"
        ? "published"
        : pubMeta.status === "failed"
          ? "failed"
          : pubMeta.status === "publishing"
            ? "publishing"
            : "scheduled";
    publications = pubMeta.platforms.map((platform) => ({
      platform,
      status: mappedStatus,
      ...(pubMeta.zernioPostId ? { zernioPostId: pubMeta.zernioPostId } : {}),
      ...(pubMeta.scheduledFor ? { scheduledFor: pubMeta.scheduledFor } : {}),
      ...(pubMeta.publishedAt ? { publishedAt: pubMeta.publishedAt } : {}),
      ...(pubMeta.error ? { error: pubMeta.error } : {}),
    }));
  }

  return {
    id: `${GENERATED_ITEM_ID_PREFIX}${g.id}`,
    hook: title,
    // AI-ролик: своё описание из params.publish_caption (1.669); без него - как раньше, заголовок.
    caption: pubMeta?.caption ?? (isGeneratedReelKind(g.kind) ? (generatedCaption(g.params) ?? title) : title),
    codeWord: "",
    reward: "",
    lang: "ru",
    kind: "regular",
    scheduledFor: at,
    publishStatus,
    url: g.url ?? "",
    downloadUrl: g.url ?? "",
    ...(g.posterUrl ? { posterUrl: g.posterUrl } : {}),
    ...(publications?.length ? { publications } : {}),
    createdAt: g.createdAt,
    generated: g,
  };
}
