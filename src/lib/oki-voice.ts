/**
 * Настройки голоса OKI и чистый текст для озвучки.
 * Идентификатор голоса и модель хранятся только здесь (сервер читает их при запросе).
 */
export const OKI_VOICE_ID = "SAz9YHcvj6GT2YYXdXww";
/** Premade River: нейтральный спокойный информативный голос, подходит куратору. Русский через Flash v2.5. */
export const OKI_VOICE_LABEL = "River";
export const OKI_TTS_MODEL = "eleven_flash_v2_5";
export const OKI_STT_MODEL = "scribe_v2";
export const OKI_TTS_LANGUAGE = "ru";

/** Символов озвучки на человека в сутки (общий бесплатный лимит аккаунта скромный). */
export const OKI_TTS_DAILY_CHAR_CAP = 1500;
/** Распознаваний на человека в сутки. */
export const OKI_STT_DAILY_CALL_CAP = 15;
export const OKI_TTS_TEXT_MAX = 2000;
export const OKI_STT_AUDIO_MAX_BYTES = 1_500_000;
export const OKI_STT_MAX_SECONDS = 30;

export const OKI_VOICE_AUTOPLAY_KEY = "xreels-oki-voice-autoplay";

export type OkiVoiceStatus = {
  available: boolean;
};

/** Текст для озвучки: убираем разметку ссылок кабинета и лишние знаки. */
export function spokenText(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[`*_#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseAutoplay(raw: string | null | undefined): boolean {
  return raw === "1" || raw === "true";
}
