/** Код реферальной ссылки в браузере: запомнить при заходе, отдать кабинету, забыть после привязки. */
import {
  clearRefCode,
  clearRefCookie,
  readRefCode,
  refCodeFromCookie,
  refCodeFromSearch,
  refCookie,
  saveRefCode,
} from "./referral";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Заход по ссылке ?ref=…: запоминаем код (адрес не трогаем, лендинг выглядит как обычно). */
export function captureRefFromLocation(): void {
  if (typeof window === "undefined") return;
  const code = refCodeFromSearch(window.location.search);
  if (!code) return;
  const s = storage();
  if (s) saveRefCode(s, code);
  document.cookie = refCookie(code);
}

/** Код, ждущий привязки к аккаунту. */
export function pendingRefCode(): string | null {
  if (typeof window === "undefined") return null;
  const s = storage();
  return (s && readRefCode(s)) || refCodeFromCookie(document.cookie);
}

export function forgetRefCode(): void {
  if (typeof window === "undefined") return;
  const s = storage();
  if (s) clearRefCode(s);
  document.cookie = clearRefCookie();
}
