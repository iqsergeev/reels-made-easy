/** Параметры, при которых главная остаётся лендингом или обрабатывает свой сценарий (вход, оплата). */
const KEEP_HOME_PARAMS = ["landing", "payment", "code", "token_hash", "type", "error", "error_description", "access_token"];

export const OKI_CHAT_PATH = "/cabinet?section=chat";

/** Вошедший пользователь на "/" без особых параметров сразу уходит в чат OKI. */
export function shouldRedirectHomeToOkiChat(search: string, hash: string, isAuthenticated: boolean): boolean {
  if (!isAuthenticated) return false;
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (KEEP_HOME_PARAMS.some((k) => params.has(k))) return false;
  if (/(access_token|error|token_hash)=/.test(hash)) return false;
  return true;
}

/** Быстрая синхронная подсказка: есть ли сохранённый токен Supabase (без сети). */
export function hasStoredSessionHint(storage: Pick<Storage, "length" | "key"> | undefined): boolean {
  if (!storage) return false;
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith("sb-") && k.endsWith("-auth-token")) return true;
    }
  } catch {
    return false;
  }
  return false;
}
