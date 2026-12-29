/** Образцы видео-шаблонов: длительность и признак короткого тизера. */
export type TemplatePreviewMeta = { kind: "sample" | "teaser"; sec: number };

export const TEMPLATE_PREVIEWS: Record<string, TemplatePreviewMeta> = {
  "beauty-before-after-scenes": { kind: "sample", sec: 17 },
  "beauty-master-tips-avatar": { kind: "teaser", sec: 7 },
  "beauty-studio-hybrid": { kind: "teaser", sec: 6 },
  "bm-case-study-hybrid": { kind: "teaser", sec: 9 },
  "bm-network-expert-blog": { kind: "teaser", sec: 6 },
  "bm-objection-answer-avatar": { kind: "teaser", sec: 10 },
  "bm-product-scenes-demo": { kind: "sample", sec: 17 },
  comment_hook_reply_v1: { kind: "sample", sec: 17 },
  "content-review-hybrid": { kind: "teaser", sec: 7 },
  "content-viral-hook-avatar": { kind: "sample", sec: 18 },
  "content-visual-story-scenes": { kind: "sample", sec: 18 },
  in_car_situational_v1: { kind: "teaser", sec: 6 },
  "kostya-montazh-01": { kind: "teaser", sec: 7 },
  "re-broker-hybrid-listing": { kind: "sample", sec: 17 },
  "re-broker-personal-blog": { kind: "sample", sec: 17 },
  "re-broker-story": { kind: "sample", sec: 18 },
  "re-broker-tips": { kind: "sample", sec: 19 },
  "re-commercial-listing": { kind: "sample", sec: 17 },
  "re-house-listing": { kind: "sample", sec: 17 },
  "re-infrastructure": { kind: "sample", sec: 17 },
  "re-land-listing": { kind: "sample", sec: 18 },
  "re-object-showcase-tour": { kind: "sample", sec: 17 },
  "re-unfinished-to-interior": { kind: "sample", sec: 18 },
  screen_chat_dialogue_v1: { kind: "sample", sec: 17 },
  walk_talk_3d_bold_v1: { kind: "teaser", sec: 8 },
  walk_talk_3d_bold_v2: { kind: "sample", sec: 20 },
  when_punchline_v1: { kind: "teaser", sec: 8 },
};

export function templatePreviewPath(id: string, ext: "mp4" | "webp"): string {
  return `/templates/niche/${id}.${ext}`;
}

/** Версия в адресе, чтобы браузер не показывал старый образец из кэша. */
export function versionedPreview(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  return url.startsWith("/templates/niche/") ? `${url}?v=2` : url;
}

/** Общие шаблоны без собственного образца не показываем в витрине, чтобы не было повторов. */
export function hasOwnShowcasePreview(row: {
  preview_video_url?: string | null;
  source_video_url?: string | null;
}): boolean {
  const url = row.preview_video_url || row.source_video_url || "";
  if (!url) return false;
  return !/(^|xreels\.one)\/templates\/(niche|video)\//.test(url);
}
