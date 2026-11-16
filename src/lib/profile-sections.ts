/**
 * Вкладка «Настройки профиля»: разделы и их якоря. Из «Студии» и «Календаря»
 * ведём сюда кнопками сразу к нужному разделу (Instagram, тариф).
 */
export const PROFILE_SECTIONS = [
  "niche",
  "instagram",
  "plan",
  "referral",
  "language",
  "account",
] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];

/** id блока на странице: profile-niche, profile-plan и т.д. */
export function profileAnchor(section: ProfileSection): string {
  return `profile-${section}`;
}

/**
 * Куда открыть вкладку по ссылке из письма (?settings=email|password) —
 * раньше это был отдельный экран «Настройки», теперь раздел «Аккаунт».
 */
export function settingsLinkSection(
  value: string | null,
): { section: ProfileSection; link: "email" | "password" } | null {
  if (value === "email" || value === "password") return { section: "account", link: value };
  return null;
}
