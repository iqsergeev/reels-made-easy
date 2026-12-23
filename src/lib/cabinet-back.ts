/** Кнопка «Назад» в разделах кабинета: глубина истории внутри кабинета и чат OKI, в который вернуться. */

/** Ключ в history.state: сколько шагов кабинета лежит под текущей записью. */
export const CABINET_DEPTH_KEY = "cabDepth";

export function cabinetDepth(state: unknown): number {
  if (!state || typeof state !== "object") return 0;
  const v = (state as Record<string, unknown>)[CABINET_DEPTH_KEY];
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** Состояние для новой записи истории: на один шаг глубже текущей. */
export function nextCabinetState<T extends Record<string, unknown>>(current: unknown, extra: T): T & { cabDepth: number } {
  return { ...extra, [CABINET_DEPTH_KEY]: cabinetDepth(current) + 1 } as T & { cabDepth: number };
}

/** Что делать по «Назад»: шаг назад по истории кабинета или в чат (прямой заход по ссылке). */
export function cabinetBackAction(state: unknown): "history" | "chat" {
  return cabinetDepth(state) > 0 ? "history" : "chat";
}

import { OKI_CONVERSATION_EVENT } from "@/lib/chat-session";

let returnChatId: string | null = null;

// Пользователь сам выбрал другой диалог (или «Новый чат»): возврат в прежний больше не нужен.
if (typeof window !== "undefined") {
  window.addEventListener(OKI_CONVERSATION_EVENT, () => {
    returnChatId = null;
  });
}

/** Чат OKI закрывается (ушли в раздел): запоминаем, какой диалог был открыт. */
export function rememberReturnOkiChat(id: string | null | undefined): void {
  returnChatId = typeof id === "string" && id.trim() ? id.trim() : null;
}

/** Id диалога, в который вернуться при следующем открытии чата (без очистки). */
export function peekReturnOkiChat(): string | null {
  return returnChatId;
}


/** Путь внутри кабинета (сам кабинет и его подстраницы). */
function inCabinet(url: string | URL | null | undefined): boolean {
  if (typeof window === "undefined") return false;
  try {
    const u = new URL(url == null ? window.location.href : String(url), window.location.href);
    return u.origin === window.location.origin && /^\/cabinet(\/|$)/.test(u.pathname);
  } catch {
    return false;
  }
}

/** Состояние для записи истории с учётом глубины кабинета (чистая функция для тестов). */
export function withCabinetDepth(
  current: unknown,
  next: unknown,
  mode: "push" | "replace",
): unknown {
  const base = next && typeof next === "object" ? (next as Record<string, unknown>) : {};
  const depth = mode === "push" ? cabinetDepth(current) + 1 : cabinetDepth(current);
  if (depth <= 0 && mode === "replace") return next;
  if (next !== null && next !== undefined && typeof next !== "object") return next;
  return { ...base, [CABINET_DEPTH_KEY]: depth };
}

let patched = false;
/**
 * Любой переход внутри кабинета (смена раздела, день в «Медиаплане», подэкран «Модулей») - шаг истории кабинета:
 * push углубляет историю, replace сохраняет глубину. Так «Назад» ведёт на предыдущий подэкран, а не в чат.
 */
export function installCabinetHistoryDepth(): void {
  if (patched || typeof window === "undefined") return;
  patched = true;
  const h = window.history;
  const push = h.pushState.bind(h);
  const replace = h.replaceState.bind(h);
  h.pushState = (data: unknown, unused: string, url?: string | URL | null) => {
    const ok = inCabinet(null) && inCabinet(url);
    push(ok ? withCabinetDepth(h.state, data, "push") : data, unused, url);
  };
  h.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
    const ok = inCabinet(null) && inCabinet(url);
    replace(ok ? withCabinetDepth(h.state, data, "replace") : data, unused, url);
  };
}

