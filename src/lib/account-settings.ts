/** Проверки форм «Настроек»: смена почты и пароля. Без сети — их покрывают тесты. */

export const MIN_PASSWORD_LENGTH = 8;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateNewEmail(next: string, current: string | null): string | null {
  const email = next.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return "Похоже, в адресе почты опечатка";
  if (current && email === current.trim().toLowerCase()) return "Это твоя текущая почта";
  return null;
}

export type PasswordForm = { current: string; next: string; confirm: string };
export type PasswordErrors = Partial<Record<keyof PasswordForm, string>>;

/** requireCurrent = false, когда пароля у аккаунта нет (вход через Google или по ссылке) или он сброшен по письму. */
export function validatePasswordChange(
  form: PasswordForm,
  requireCurrent: boolean,
): PasswordErrors {
  const errors: PasswordErrors = {};
  if (requireCurrent && form.current.length === 0) errors.current = "Введи текущий пароль";
  if (form.next.length < MIN_PASSWORD_LENGTH) {
    errors.next = `Пароль от ${MIN_PASSWORD_LENGTH} символов`;
  } else if (requireCurrent && form.next === form.current) {
    errors.next = "Новый пароль совпадает с текущим";
  }
  if (form.confirm !== form.next) errors.confirm = "Пароли не совпадают";
  return errors;
}

/**
 * Есть ли у аккаунта вход по почте и паролю. У тех, кто пришёл только через
 * Google и других провайдеров, identity с provider "email" нет, и текущего пароля
 * у них не спрашиваем.
 */
export function hasEmailIdentity(
  identities: readonly { provider: string }[] | null | undefined,
  appProvider?: string | null,
): boolean {
  if (identities && identities.length > 0) {
    return identities.some((identity) => identity.provider === "email");
  }
  return appProvider === "email" || appProvider == null;
}
