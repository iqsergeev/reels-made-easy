/**
 * Позиция прокрутки чата (1.479): при открытии чата не прыгаем наверх.
 * Для каждого диалога помним, на сколько пикселей человек был выше конца ленты.
 * Открыли снова - встаём туда же; позиции нет или человек был у конца - открываем у последних сообщений.
 * Храним в sessionStorage: на вкладку, без лишних следов на устройстве.
 */

export const SCROLL_KEY = "xreels-chat-scroll";
export const CONV_KEY = "xreels-chat-conv";
/** Ближе этого к концу ленты - считаем, что человек внизу. */
export const AT_END_PX = 24;
const MAX_ITEMS = 50;

type Positions = Record<string, number>;

function readAll(): Positions {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(SCROLL_KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: Positions = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function writeAll(all: Positions) {
  try {
    const keys = Object.keys(all);
    if (keys.length > MAX_ITEMS) for (const k of keys.slice(0, keys.length - MAX_ITEMS)) delete all[k];
    window.sessionStorage.setItem(SCROLL_KEY, JSON.stringify(all));
  } catch {
    // Без sessionStorage - позиция не запомнится, чат откроется внизу.
  }
}

/** Ключ диалога: id из списка «Твои чаты» или "default", пока диалогов нет. */
export function chatKey(id: string | null | undefined): string {
  return id && id.trim() ? id : "default";
}

export function readActiveChatKey(): string {
  try {
    return chatKey(window.sessionStorage.getItem(CONV_KEY));
  } catch {
    return "default";
  }
}

export function saveActiveChatKey(id: string | null | undefined): void {
  try {
    window.sessionStorage.setItem(CONV_KEY, chatKey(id));
  } catch {
    // Без sessionStorage - ключ "default".
  }
}

/** Расстояние от низа видимой части до конца ленты. */
export function distanceFromEnd(el: { scrollHeight: number; scrollTop: number; clientHeight: number }): number {
  return Math.max(0, Math.round(el.scrollHeight - el.scrollTop - el.clientHeight));
}

export function saveChatScroll(key: string, distance: number): void {
  const all = readAll();
  delete all[key];
  if (distance > AT_END_PX) all[key] = Math.round(distance);
  writeAll(all);
}

export function readChatScroll(key: string): number | null {
  const v = readAll()[key];
  return typeof v === "number" ? v : null;
}

export function forgetChatScroll(key: string): void {
  const all = readAll();
  if (!(key in all)) return;
  delete all[key];
  writeAll(all);
}

/**
 * Куда встать при открытии: scrollTop для сохранённой позиции или конец ленты.
 * stick=false - человек был выше конца, ленту к концу не притягиваем.
 */
export function restoreTarget(
  el: { scrollHeight: number; clientHeight: number },
  saved: number | null,
): { top: number; stick: boolean } {
  const end = Math.max(0, el.scrollHeight - el.clientHeight);
  if (saved === null || saved <= AT_END_PX) return { top: end, stick: true };
  return { top: Math.max(0, end - saved), stick: false };
}

/**
 * Открытие чата OKI с перепиской (2026-12-20): всегда у последних сообщений внизу ленты.
 * Сохранённую позицию при открытии не используем: если человек раньше ушёл вверх, лента открывалась
 * в середине или у начала, а поздние карточки только увеличивали расстояние до конца.
 * stick=true - лента держит низ и после поздней подгрузки содержимого, пока человек сам не прокрутит вверх.
 */
export function openTarget(el: { scrollHeight: number; clientHeight: number }): { top: number; stick: boolean } {
  return { top: Math.max(0, el.scrollHeight - el.clientHeight), stick: true };
}
