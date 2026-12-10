/** Проверки форм «Настроек»: смена почты. Без сети — их покрывают тесты. */
import { cabinetDict } from "./cabinet-i18n";
import type { Lang } from "./i18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateNewEmail(
  next: string,
  current: string | null,
  lang: Lang = "ru",
): string | null {
  const t = cabinetDict(lang).validation;
  const email = next.trim().toLowerCase();
  if (!email) return t.emailEmpty;
  if (!EMAIL_RE.test(email)) return t.emailTypo;
  if (current && email === current.trim().toLowerCase()) return t.emailSame;
  return null;
}
