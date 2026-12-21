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

/** Запас сверху под плавающую плашку OKI, чтобы первая строка нового ответа не пряталась под ней. */
export const TYPEWRITER_TOP_INSET_FALLBACK_PX = 60;
/** Запас снизу над полем ввода, чтобы печатаемая строка не прижималась к самому краю экрана. */
export const TYPEWRITER_BOTTOM_MARGIN_PX = 36;

export function readFeedTopInset(el: HTMLElement): number {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") {
    return TYPEWRITER_TOP_INSET_FALLBACK_PX;
  }
  const pad = Number.parseFloat(window.getComputedStyle(el).paddingTop);
  if (Number.isFinite(pad) && pad >= 32) return Math.round(pad);
  return TYPEWRITER_TOP_INSET_FALLBACK_PX;
}

/**
 * Позиция экрана в момент прихода нового ответа OKI:
 * если ответ (с учётом нижней подписи/кнопок) не помещается в экран - встаём точно на начало ответа
 * под плавающей шапкой OKI; короткий ответ остаётся естественно у низа ленты без лишнего прыжка.
 */
export function replyStartTarget(input: {
  feedTop: number;
  feedClientHeight: number;
  feedScrollTop: number;
  feedScrollHeight: number;
  bubbleTop: number;
  bubbleHeight: number;
  topInset?: number;
  bottomMargin?: number;
}): { top: number; overflows: boolean } {
  const topInset = input.topInset ?? TYPEWRITER_TOP_INSET_FALLBACK_PX;
  const bottomMargin = input.bottomMargin ?? TYPEWRITER_BOTTOM_MARGIN_PX;
  const maxScroll = Math.max(0, input.feedScrollHeight - input.feedClientHeight);
  const bubbleOffsetTop = input.feedScrollTop + (input.bubbleTop - input.feedTop);
  const startTop = Math.max(0, Math.min(maxScroll, Math.round(bubbleOffsetTop - topInset)));
  const available = Math.max(1, input.feedClientHeight - topInset - bottomMargin);
  const overflows = input.bubbleHeight > available || startTop < maxScroll;
  return { top: startTop, overflows };
}

/**
 * Следующая позиция прокрутки за кареткой печатной машинки:
 * пока каретка выше нижнего порога видимой области - экран не двигается;
 * как только печатная машинка доходит до низа экрана - плавно сдвигаем ленту вниз вслед за строкой.
 */
export function typewriterFollowTarget(input: {
  feedBottom: number;
  feedScrollTop: number;
  feedScrollHeight: number;
  feedClientHeight: number;
  caretBottom: number;
  bottomMargin?: number;
}): number | null {
  const bottomMargin = input.bottomMargin ?? TYPEWRITER_BOTTOM_MARGIN_PX;
  const threshold = input.feedBottom - bottomMargin;
  const overflow = input.caretBottom - threshold;
  if (overflow <= 1) return null;
  const maxScroll = Math.max(0, input.feedScrollHeight - input.feedClientHeight);
  const nextTop = Math.min(maxScroll, Math.round(input.feedScrollTop + overflow));
  if (nextTop <= input.feedScrollTop + 0.5) return null;
  return nextTop;
}
