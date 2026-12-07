/**
 * Вкладка «Профиль»: разделы и их якоря. Из «Студии» и «Библиотеки»
 * ведём сюда кнопками сразу к нужному разделу (автопилот, Instagram). Тариф и оплата - блок в «Социальных сетях».
 * Язык, почта, пароль и документы живут отдельно, в «Настройках аккаунта» (экран "settings").
 */
export const PROFILE_SECTIONS = ["autopilot", "niche", "instagram", "tiktok", "facebook", "referral"] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

/**
 * Куда ведут кнопки-плашки из «Студии» и «Библиотеки»: раздел «Профиля»
 * или "plan" - блок тарифа и оплаты в «Социальных сетях».
 */
export type ProfileTarget = ProfileSection | "plan";

/** id блока тарифа в «Социальных сетях». Старые ссылки ?section=subscription ведут сюда. */
export const SUBSCRIPTION_ANCHOR = "subscription-plan";

/** id блока на странице: profile-niche, profile-plan и т.д. */
export function profileAnchor(section: ProfileSection): string {
  return `profile-${section}`;
}

/** Разделы «Настроек аккаунта» и их якоря: settings-email, settings-password и т.д. */
export const ACCOUNT_SETTINGS_SECTIONS = ["language", "oki", "email", "password", "documents"] as const;
export type AccountSettingsSection = (typeof ACCOUNT_SETTINGS_SECTIONS)[number];

export function settingsAnchor(section: AccountSettingsSection): string {
  return `settings-${section}`;
}

/**
 * Ссылка из письма (?settings=email|password) открывает «Настройки аккаунта»
 * сразу на нужном разделе: смена почты или новый пароль после сброса.
 */
export function settingsLinkSection(value: string | null): "email" | "password" | null {
  if (value === "email" || value === "password") return value;
  return null;
}
