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

export function notifyOkiConversationChanged(): void {
  window.dispatchEvent(new Event(OKI_CONVERSATION_EVENT));
}
