import type { GuidePlanItem } from "./oki-guide-context";

export type GuideContentItem = GuidePlanItem & {
  videoUrl: string | null;
  downloadUrl: string | null;
  posterUrl: string | null;
  mediaType: "video" | "image";
};

export type GuideContentView = {
  ok: true;
  plan: GuideContentItem[];
  ready: GuideContentItem[];
  processing: number;
};
