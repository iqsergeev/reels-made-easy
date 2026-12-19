/**
 * Голос OKI - только платная подписка или владелец.
 * Бесплатная версия остаётся текстовой: и клиент, и сервер проверяют одно правило.
 */
export function canOkiVoice(access: { active: boolean; admin: boolean }): boolean {
  return Boolean(access.active || access.admin);
}

export const OKI_VOICE_LOCK_HINT_RU = "В платной подписке я говорю с тобой голосом";
export const OKI_VOICE_LOCK_HINT_EN = "With a paid subscription I can talk with you by voice";

export function okiVoiceLockHint(lang: "ru" | "en" = "ru"): string {
  return lang === "en" ? OKI_VOICE_LOCK_HINT_EN : OKI_VOICE_LOCK_HINT_RU;
}
