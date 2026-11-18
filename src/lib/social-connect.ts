/**
 * Подключение соцсетей через Zernio: разбор ошибок возврата OAuth и открытие ссылки в новой вкладке.
 * Без сети и без DOM-зависимостей, кроме openConnectTab (получает window снаружи).
 */
import type { ConnectPlatform } from "./instagram-connect";

/**
 * Вид ошибки подключения. Неизвестные коды Zernio - generic (список у Zernio не полный).
 * - duplicate: аккаунт уже подключён (instagram_login_method_mismatch - тот же Instagram уже
 *   подключён через вход Facebook, Zernio ничего не меняет);
 * - limit: лимит аккаунтов/профилей или оплата тарифа сервиса публикации;
 * - cancelled: человек отменил вход или не дал разрешения;
 * - mismatch: вошёл в другой аккаунт, а не в тот, что переподключали;
 * - no_pages: у Facebook не выбрана или нет страницы;
 * - personal: личный аккаунт Instagram (нужен Автор или Бизнес).
 */
export type ConnectErrorKind =
  "duplicate" | "limit" | "cancelled" | "mismatch" | "no_pages" | "personal" | "generic";

export function connectErrorKind(code: string | null | undefined): ConnectErrorKind {
  const c = (code ?? "").trim().toLowerCase();
  if (!c) return "generic";
  if (
    c === "instagram_login_method_mismatch" ||
    c.includes("already_connected") ||
    c === "duplicate"
  )
    return "duplicate";
  if (
    c === "account_limit_exceeded" ||
    c === "profile_limit_exceeded" ||
    c === "platform_account_limit" ||
    c === "payment_required" ||
    c === "limit"
  )
    return "limit";
  if (
    c === "oauth_denied" ||
    c === "access_denied" ||
    c === "cancelled" ||
    c === "connection_cancelled"
  )
    return "cancelled";
  if (c === "account_mismatch" || c === "reconnect_account_mismatch") return "mismatch";
  if (
    c === "no_facebook_pages" ||
    c === "facebook_pages_error" ||
    c === "platform_requires_destination"
  )
    return "no_pages";
  if (c === "personal_account_not_supported") return "personal";
  return "generic";
}

/** Ответ Zernio на запрос ссылки подключения (до OAuth): 402/403 с кодом лимита. */
export function connectUrlErrorCode(
  status: number,
  body: Record<string, unknown>,
): "limit" | "unavailable" {
  const code = String(body["code"] ?? body["error"] ?? "").toLowerCase();
  if (/platform_account_limit|account_limit|profile_limit|payment_required/.test(code))
    return "limit";
  if (status === 402) return "limit";
  if (status === 403 && /limit|plan/.test(String(body["error"] ?? "").toLowerCase()))
    return "limit";
  return "unavailable";
}

type TabWindow = Pick<Window, "open" | "location">;

/**
 * Открывает подключение в новой вкладке. Вкладку открываем сразу по клику (иначе Safari
 * на телефоне её заблокирует), ссылку подставляем, когда сервер её вернёт.
 * Если вкладку не дали открыть - переходим в этой же вкладке. Ошибка - вкладку закрываем.
 */
export async function openConnectTab(
  getUrl: () => Promise<string>,
  win: TabWindow,
  placeholder = "Открываем подключение…",
): Promise<"tab" | "same"> {
  let tab: Window | null = null;
  try {
    tab = win.open("", "_blank");
  } catch {
    tab = null;
  }
  try {
    if (tab?.document?.body) {
      tab.document.title = placeholder;
      tab.document.body.textContent = placeholder;
    }
  } catch {
    // Пустая вкладка не нашего источника - не страшно.
  }
  try {
    const url = await getUrl();
    if (!/^https:\/\//.test(url)) throw new Error("bad url");
    if (tab && !tab.closed) {
      try {
        tab.opener = null;
      } catch {
        // ignore
      }
      tab.location.href = url;
      return "tab";
    }
    win.location.assign(url);
    return "same";
  } catch (e) {
    try {
      tab?.close();
    } catch {
      // ignore
    }
    throw e;
  }
}

export type { ConnectPlatform };
