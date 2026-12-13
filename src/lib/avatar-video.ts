/**
 * «Видео с аватаром» (модуль HeyGen, 1.443): чистые правила без сети.
 * Длительность - только оценка по длине текста (≈5 с на 59 знаков, ≈16 с на 180), как в образце.
 */

export const AVATAR_ASPECTS = ["9:16", "16:9", "1:1"] as const;
export type AvatarAspect = (typeof AVATAR_ASPECTS)[number];
export const AVATAR_QUALITIES = ["1080p", "720p"] as const;
export type AvatarQuality = (typeof AVATAR_QUALITIES)[number];
export const AVATAR_SCRIPT_MAX = 1500;
/** Модель в каталоге «Моего контента» для готовых видео с аватаром. */
export const AVATAR_MODEL_ID = "heygen-avatar";
/** task_id строки generated_content: "heygen:<video_id>" - по нему статус спрашиваем у сервиса. */
export const HEYGEN_TASK_PREFIX = "heygen:";

export function estimateSpeechSeconds(text: string): number {
  const n = text.trim().length;
  if (!n) return 0;
  return Math.max(1, Math.round(n / 11.3));
}

export function isHeygenTask(taskId: string | null | undefined): boolean {
  return typeof taskId === "string" && taskId.startsWith(HEYGEN_TASK_PREFIX);
}

export function heygenVideoId(taskId: string | null | undefined): string | null {
  return isHeygenTask(taskId) ? taskId!.slice(HEYGEN_TASK_PREFIX.length) || null : null;
}

/** Фото для аватара: jpeg/png до 10 МБ. Речь из файла: mp3/wav/m4a до 10 МБ. */
export const AVATAR_PHOTO_TYPES = ["image/jpeg", "image/png"] as const;
export const AVATAR_AUDIO_TYPES = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/mp4", "audio/x-m4a", "audio/m4a"] as const;
export const AVATAR_UPLOAD_MAX = 10 * 1024 * 1024;
