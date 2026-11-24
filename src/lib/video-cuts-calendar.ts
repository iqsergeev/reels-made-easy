/** «Нарезка видео» → «Календарь»: выбор свободных слотов для клипов (чистые функции). */
import {
  CALENDAR_MAX_REELS,
  DEFAULT_SLOT_TIMES,
  nextSlotAfter,
  type SlotTimes,
} from "./calendar-slots";

/** Партия нарезки в reel_batches.kind (0042). */
export const CUTS_BATCH_KIND = "cuts";

/** Сколько клипов можно поставить за одно нажатие (в нарезке их 3-5). */
export const CUTS_PLACE_MAX = 10;

export type CutPlaceMode = "nearest" | "at" | "now";

export type CutPlaceError =
  "subscription_required" | "not_found" | "not_ready" | "past" | "calendar_full" | "save";

/**
 * Свободные слоты для count клипов: начиная с первого слота не раньше start
 * (start сам подходит, если он ровно на слоте), пропуская занятые.
 * occupied - время уже стоящих в календаре роликов (ISO). Лимит max - сколько роликов
 * может стоять впереди now, как у assignCalendarSlots. Не хватило места - вернёт меньше.
 */
export function pickFreeSlots(p: {
  occupied: (string | null | undefined)[];
  start: Date;
  count: number;
  slots?: SlotTimes;
  now?: Date;
  max?: number;
}): string[] {
  const slots = p.slots && p.slots.length ? p.slots : DEFAULT_SLOT_TIMES;
  const now = p.now ?? new Date();
  const max = p.max ?? CALENDAR_MAX_REELS;
  const taken = new Set<number>();
  for (const iso of p.occupied) {
    const ms = iso ? Date.parse(iso) : NaN;
    if (Number.isFinite(ms)) taken.add(ms);
  }
  let ahead = [...taken].filter((ms) => ms > now.getTime()).length;
  const from = p.start.getTime() > now.getTime() ? p.start : now;
  // nextSlotAfter строго позже - отступаем на миллисекунду, чтобы сам start подходил.
  let cursor = nextSlotAfter(new Date(from.getTime() - 1), slots);
  const out: string[] = [];
  // Ограничитель на случай странных данных: не дальше ~2 лет вперёд.
  for (let guard = 0; out.length < p.count && guard < 3000; guard += 1) {
    if (ahead >= max) break;
    const ms = cursor.getTime();
    if (ms > now.getTime() && !taken.has(ms)) {
      out.push(cursor.toISOString());
      taken.add(ms);
      ahead += 1;
    }
    cursor = nextSlotAfter(cursor, slots);
  }
  return out;
}
