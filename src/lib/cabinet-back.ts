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
