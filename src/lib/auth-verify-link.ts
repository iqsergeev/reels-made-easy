/**
 * Ссылка с кодом из письма: https://app.trygrowig.com/auth/verify?code=12345678&email=user%40example.com
 * Открывается на странице входа, код проверяется сам. Здесь только разбор адреса, без сети.
 * Код нигде не пишем: ни в логи, ни в аналитику (её на сайте нет), а из адресной строки убираем сразу.
 */
import { EMAIL_CODE_MAX_LENGTH, cleanCode, isCompleteCode } from "./auth-code";

export const VERIFY_PATH = "/auth/verify";

export type VerifyLink = { email: string; code: string };

/** Почта из адреса: если шаблон не закодировал «+», он приходит пробелом - возвращаем плюс. */
function readEmail(raw: string | null): string {
  if (!raw) return "";
  const email = raw.trim().replace(/ /g, "+");
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : "";
}

/**
 * Разбираем ?code=...&email=.... Возвращаем:
 *  - null, если в адресе нет ни кода, ни почты (обычное открытие страницы);
 *  - email и code, где code пустой, если с кодом что-то не так (тогда показываем обычную форму).
 */
export function parseVerifyLink(search: string): VerifyLink | null {
  const params = new URLSearchParams(search);
  if (!params.has("code") && !params.has("email")) return null;
  const code = cleanCode(params.get("code") ?? "");
  return {
    email: readEmail(params.get("email")),
    code: isCompleteCode(code) && (params.get("code") ?? "").length <= EMAIL_CODE_MAX_LENGTH + 4 ? code : "",
  };
}

/** Canonical email links carry only a hash in the fragment (never in HTTP logs). */
export function parseVerifyTokenHash(fragment: string): string | null {
  const match = /^#token_hash=([a-f0-9]{56,64})$/i.exec(fragment);
  return match?.[1] ?? null;
}
