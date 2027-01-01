/**
 * «Видео с аватаром» в чате OKI: свой голос и свои аватары.
 * Чистые правила без сети: виды голоса, выбор кадра из «Моих аватаров», язык речи.
 */
import { STORAGE_REF_PREFIX } from "./chat-attachment-parse";

export const EXPERT_VOICE_KINDS = ["preset", "eleven", "clone", "avatar"] as const;
export type ExpertVoiceKind = (typeof EXPERT_VOICE_KINDS)[number];

export type ExpertOwnAvatarFile = { kind: string; name: string; path: string };

/**
 * Кадр для говорящего аватара из паспорта «Мои аватары».
 * Сам фото-паспорт - лист 16:9 (фигура в полный рост и портрет), для говорящей головы он не годится,
 * поэтому берём исходное фото человека (photo-1...), затем любое другое фото, и только потом паспорт.
 */
export function pickOwnAvatarPortrait<T extends ExpertOwnAvatarFile>(
  files: readonly T[],
): T | null {
  const images = files.filter((f) => f.kind === "image");
  const original = images
    .filter((f) => /^photo-\d+$/i.test(f.name))
    .sort((a, b) => Number(a.name.slice(6)) - Number(b.name.slice(6)))[0];
  if (original) return original;
  const other = images.find((f) => f.name !== "passport");
  if (other) return other;
  return images.find((f) => f.name === "passport") ?? null;
}

/** Записанный при создании аватара голос человека. */
export function pickOwnAvatarVoice<T extends ExpertOwnAvatarFile>(files: readonly T[]): T | null {
  const audio = files.filter((f) => f.kind === "audio");
  return audio.find((f) => f.name === "voice") ?? audio[0] ?? null;
}

export function avatarFileRef(path: string): string {
  return STORAGE_REF_PREFIX + path;
}

/** Язык речи по тексту: кириллица - русский (тогда ставим ударения). */
export function speechLanguage(text: string): "ru" | "en" {
  return /[\u0400-\u04FF]/.test(text) ? "ru" : "en";
}
