/**
 * Голос OKI - только платная подписка или владелец.
 * Бесплатная версия остаётся текстовой: и клиент, и сервер проверяют одно правило.
 */
export function canOkiVoice(access: { active: boolean; admin: boolean }): boolean {
  return Boolean(access.active || access.admin);
}

export const OKI_VOICE_LOCK_HINT_RU = "Записывать голосовые можно в платной версии";
export const OKI_VOICE_LOCK_HINT_EN = "Voice messages can be recorded in the paid plan";

export function okiVoiceLockHint(lang: "ru" | "en" = "ru"): string {
  return lang === "en" ? OKI_VOICE_LOCK_HINT_EN : OKI_VOICE_LOCK_HINT_RU;
}
