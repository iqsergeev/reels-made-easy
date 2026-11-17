/** Разбор ссылки «Подтвердить почту» в браузере (без node:crypto). */
export const VERIFY_PARAM = "verify";

export function isEmailTokenShape(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}
