import type { PromptTemplate } from "./prompt-templates";
import { YAPPING_RECORDING_MODEL } from "./yapping-recording";

export type CommunityTemplateStatus = "pending" | "approved" | "rejected";

export type CommunityVideoTemplate = {
  id: string;
  authorUserId: string;
  sourceGenerationId: string;
  title: string;
  prompt: string;
  videoUrl: string | null;
  posterUrl: string | null;
  model: string;
  aspectRatio: string;
  durationSec: number | null;
  category: string;
  status: CommunityTemplateStatus;
  remixCount: number;
  createdAt: string;
  approvedAt: string | null;
  isOwn: boolean;
};

export type MyPublishedTemplateStatus = {
  id: string;
  sourceGenerationId: string;
  title: string;
  status: CommunityTemplateStatus;
  remixCount: number;
};

export const MAX_TEMPLATE_TITLE_CHARS = 80;

/** Нормализует название шаблона: убирает лишние пробелы и ограничивает длину. */
export function normalizeTemplateTitle(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_TEMPLATE_TITLE_CHARS);
}

/** Предлагает компактное название шаблона на основе промпта. */
export function suggestTemplateTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const firstSentence = cleaned.split(/[.!?\n]/)[0]?.trim() || cleaned;
  if (firstSentence.length <= 56) return firstSentence;
  return firstSentence.slice(0, 55).trimEnd() + "...";
}

/** Можно ли опубликовать генерацию в библиотеке шаблонов (только готовые AI-видео с промптом). */
export function canPublishGenerationAsTemplate(item: {
  kind: string;
  status: string;
  model: string;
  hidden?: boolean;
  prompt?: string;
}): boolean {
  if (item.kind !== "video") return false;
  if (item.status !== "ready") return false;
  if (item.hidden) return false;
  if (item.model === YAPPING_RECORDING_MODEL) return false;
  return Boolean(item.prompt && item.prompt.trim().length > 0);
}

/** Админы публикуют сразу в библиотеку, остальные пользователи - на модерацию. */
export function resolveInitialTemplateStatus(isAdmin: boolean): CommunityTemplateStatus {
  return isAdmin ? "approved" : "pending";
}

/** Склонение счётчика ремиксов для UI. */
export function formatRemixCount(count: number, lang: "ru" | "en" = "ru"): string {
  const n = Math.max(0, Math.floor(count));
  if (lang === "en") return n === 1 ? "1 remix" : `${n} remixes`;
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${n} ремиксов`;
  if (mod10 === 1) return `${n} ремикс`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} ремикса`;
  return `${n} ремиксов`;
}

/** Конвертирует шаблон сообщества в формат PromptTemplate для VideoStudio. */
export function toCommunityPromptTemplate(tpl: CommunityVideoTemplate): PromptTemplate {
  return {
    id: `community-${tpl.id}`,
    communityTemplateId: tpl.id,
    model: tpl.model,
    remixCount: tpl.remixCount,
    icon: "film",
    tone: "dark",
    aspect: tpl.aspectRatio || "9:16",
    ...(tpl.durationSec ? { duration: tpl.durationSec } : {}),
    ...(tpl.videoUrl ? { videoUrl: tpl.videoUrl } : {}),
    ...(tpl.posterUrl ? { posterUrl: tpl.posterUrl } : {}),
    title: { ru: tpl.title, en: tpl.title },
    lead: { ru: tpl.prompt, en: tpl.prompt },
    prompt: { ru: tpl.prompt, en: tpl.prompt },
  };
}
