/**
 * Озвучка по сохранённому voice ID (MCP list_voices, estimate_voiceover, generate_voiceover).
 * Чистые расчёты и проверки - без базы, чтобы удобно тестировать.
 */
import { estimateSpeechSeconds } from "./avatar-video";
import { OKI_VOICES } from "./oki-voices";

/** Озвучка считается как этап озвучки сюжетного ролика: 4 кредита за каждые начатые 30 секунд речи. */
export const VOICEOVER_CREDITS_PER_30S = 4;
export const VOICEOVER_TEXT_MAX = 3000;
export const VOICEOVER_LANGUAGES = ["ru", "en"] as const;
export type VoiceoverLanguage = (typeof VOICEOVER_LANGUAGES)[number];

export type VoiceoverEstimate = {
  estimatedSeconds: number;
  estimatedCredits: number;
};

/** Стоимость до запуска: по длине текста (около 11 символов в секунду), минимум 1 кредит. */
export function estimateVoiceover(text: string): VoiceoverEstimate {
  const estimatedSeconds = estimateSpeechSeconds(text);
  const estimatedCredits = Math.max(
    1,
    Math.ceil((VOICEOVER_CREDITS_PER_30S * estimatedSeconds) / 30 - 1e-9),
  );
  return { estimatedSeconds, estimatedCredits };
}

export type SavedVoice = {
  voiceId: string;
  name: string;
  language: string | null;
  gender: string | null;
  previewUrl: string | null;
  source: "builtin" | "saved";
};

export function builtinVoices(): SavedVoice[] {
  return OKI_VOICES.map((v) => ({
    voiceId: v.id,
    name: v.name.ru,
    language: "ru",
    gender: v.gender,
    previewUrl: null,
    source: "builtin" as const,
  }));
}

export function isBuiltinVoiceId(id: string): boolean {
  return OKI_VOICES.some((v) => v.id === id);
}

/** Идентификатор голоса: буквы, цифры, дефис и подчёркивание. */
export function isVoiceIdShape(id: string): boolean {
  return /^[A-Za-z0-9_-]{6,80}$/.test(id);
}

/** Убирает названия сторонних сервисов из любых текстов, которые уходят наружу. */
export function neutralVoiceText(s: string | null | undefined): string | null {
  if (!s) return null;
  const out = s
    .replace(/eleven\s*labs|elevenlabs|heygen|yandex|speechkit|ruaccent|grok|zernio/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return out || null;
}
