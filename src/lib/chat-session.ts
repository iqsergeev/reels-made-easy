/** «Новый чат»: прошлые сообщения не удаляются, просто скрываются (метка времени на этом устройстве). */
export const SINCE_KEY = "xreels-chat-since";
/** Событие для уже открытого чата: прочитать метку заново и показать пустой стартовый экран OKI. */
export const NEW_CHAT_EVENT = "xreels:new-chat";

/** Начать новый чат из любого места кабинета (левое меню): метка + событие. */
export function requestNewChat(): void {
  try {
    window.localStorage.setItem(SINCE_KEY, String(Date.now()));
  } catch {
    // Без localStorage - только до перезагрузки.
  }
  window.dispatchEvent(new Event(NEW_CHAT_EVENT));
}

/**
 * Несколько чатов OKI: диалог сменился («Новый чат» создал новый или открыт другой из списка).
 * Открытый чат перечитывает ленту, боковое меню - список диалогов.
 */
export const OKI_CONVERSATION_EVENT = "xreels:oki-conversation";

/** Подробности смены диалога: id нового активного (если известен) и fresh - это только что созданный пустой «Новый чат». */
export type OkiConversationDetail = { id?: string | null; fresh?: boolean };

export function notifyOkiConversationChanged(detail: OkiConversationDetail = {}): void {
  window.dispatchEvent(new CustomEvent<OkiConversationDetail>(OKI_CONVERSATION_EVENT, { detail }));
}

/** Детали из события смены диалога (старые вызовы без деталей - пустой объект). */
export function conversationDetail(e: Event): OkiConversationDetail {
  const d = (e as CustomEvent<OkiConversationDetail | null>).detail;
  return d && typeof d === "object" ? d : {};
}

/** Список «Мои чаты» изменился без смены открытого диалога (например, сохранён чат «Видео с подложкой»). */
export const OKI_CONVERSATIONS_LIST_EVENT = "xreels:oki-conversations-list";

export function notifyOkiConversationsListChanged(): void {
  window.dispatchEvent(new Event(OKI_CONVERSATIONS_LIST_EVENT));
}
