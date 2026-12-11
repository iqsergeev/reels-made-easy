/**
 * Возврат по ссылке из письма. Сервер входа (GoTrue) после перехода по кнопке «Войти в xReels»
 * отправляет человека на адрес redirect_to, а если его нет в письме или он не в списке
 * разрешённых - на корень сайта (лендинг), с токенами или ошибкой в хэше адреса:
 *   /#access_token=...&type=magiclink      - ссылка сработала, сессия приходит в хэше;
 *   /#error=access_denied&error_code=otp_expired&... - ссылка устарела или уже использована.
 * Лендинг про вход ничего не знал, поэтому человек «вошёл» и оставался на главной.
 * Здесь только разбор адреса, без сети.
 */

export type AuthReturn = "session" | "error" | null;

/** Параметр экрана входа: ссылка из письма не сработала, нужен новый код. */
export const LINK_EXPIRED_PARAM = "link";
export const LINK_EXPIRED_VALUE = "expired";
export const LINK_EXPIRED_HREF = `/login?${LINK_EXPIRED_PARAM}=${LINK_EXPIRED_VALUE}`;

/** Что пришло в хэше адреса: открытая сессия, ошибка ссылки или ничего про вход. */
export function parseAuthReturn(hash: string): AuthReturn {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.has("error") || params.has("error_code") || params.has("error_description")) return "error";
  if (params.has("access_token")) return "session";
  return null;
}

/** Пришли на экран входа по устаревшей ссылке из письма (через ?link=expired или хэш с ошибкой). */
export function isLinkExpired(search: string, hash: string): boolean {
  return (
    new URLSearchParams(search).get(LINK_EXPIRED_PARAM) === LINK_EXPIRED_VALUE ||
    parseAuthReturn(hash) === "error"
  );
}
