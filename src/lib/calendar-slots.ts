/**
 * Раскладка готовых роликов по календарю.
 *
 *  Слоты — 07:00, 14:00 и 19:00 в Europe/Moscow (UTC+3 круглый год, без перехода
 *  на летнее время). Это часовой пояс продукта и Александра; отдельной настройки
 *  таймзоны в профиле пока нет, поэтому не берём таймзону браузера: иначе слоты
 *  «поедут», если человек откроет кабинет из другой страны.
 *
 *  Первый свободный слот: сегодняшний, если его время ещё строго в будущем;
 *  иначе — следующий (если сейчас 19:01, это завтра 07:00). Новые ролики
 *  дописываются после уже назначенных, дырки не заполняем, старые слоты не двигаем.
 */
export const CALENDAR_TIME_ZONE = "Europe/Moscow";
export const CALENDAR_SLOT_TIMES = ["07:00", "14:00", "19:00"] as const;
export const CALENDAR_POSTS_PER_DAY = CALENDAR_SLOT_TIMES.length;
export const CALENDAR_MAX_REELS = 90;

/** Москва — постоянно UTC+3. */
const MSK_OFFSET_MS = 3 * 3600_000;

export type CalendarSlotReel = { id: string; scheduledFor: string | null };

export type AssignedCalendarSlot = {
  id: string;
  scheduledFor: string;
  /** true, если слот только что назначили (ещё не было scheduledFor). */
  assigned: boolean;
};

type CivilDate = { year: number; month: number; day: number };

function mskDate(instant: Date): CivilDate {
  const msk = new Date(instant.getTime() + MSK_OFFSET_MS);
  return { year: msk.getUTCFullYear(), month: msk.getUTCMonth() + 1, day: msk.getUTCDate() };
}

function mskMinutes(instant: Date): number {
  const msk = new Date(instant.getTime() + MSK_OFFSET_MS);
  return msk.getUTCHours() * 60 + msk.getUTCMinutes();
}

function slotMinutes(index: number): number {
  const [h, m] = CALENDAR_SLOT_TIMES[index]!.split(":").map(Number);
  return h! * 60 + m!;
}

/** Гражданская дата + часы:минуты Москвы → UTC-instant. */
export function moscowSlotUtc(date: CivilDate, time: string): Date {
  const [h, m] = time.split(":").map(Number);
  return new Date(Date.UTC(date.year, date.month - 1, date.day, h! - 3, m, 0, 0));
}

function addDays(date: CivilDate, days: number): CivilDate {
  const utc = Date.UTC(date.year, date.month - 1, date.day + days);
  const d = new Date(utc);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function slotIndexAtOrAfterMinutes(minutes: number): number | null {
  for (let i = 0; i < CALENDAR_POSTS_PER_DAY; i += 1) {
    if (slotMinutes(i) > minutes) return i;
  }
  return null;
}

/** Первый слот, который строго позже now. */
export function nextSlotAfter(now: Date): Date {
  const date = mskDate(now);
  const minutes = mskMinutes(now);
  const todayIndex = slotIndexAtOrAfterMinutes(minutes);
  if (todayIndex !== null) return moscowSlotUtc(date, CALENDAR_SLOT_TIMES[todayIndex]!);
  return moscowSlotUtc(addDays(date, 1), CALENDAR_SLOT_TIMES[0]!);
}

/** Следующий слот после уже занятого (даже если он в прошлом). */
export function slotAfter(instant: Date): Date {
  const date = mskDate(instant);
  const minutes = mskMinutes(instant);
  // Если instant точно совпал со слотом, берём следующий.
  const exact = CALENDAR_SLOT_TIMES.findIndex((_, i) => slotMinutes(i) === minutes);
  const idx = exact >= 0 ? exact + 1 : (slotIndexAtOrAfterMinutes(minutes) ?? CALENDAR_POSTS_PER_DAY);
  if (idx < CALENDAR_POSTS_PER_DAY) return moscowSlotUtc(date, CALENDAR_SLOT_TIMES[idx]!);
  return moscowSlotUtc(addDays(date, 1), CALENDAR_SLOT_TIMES[0]!);
}

function later(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

/**
 * Назначает слоты роликам без scheduledFor. Уже проставленные не меняет.
 * Порядок reels — порядок появления (сначала старые партии).
 */
export function assignCalendarSlots(
  reels: CalendarSlotReel[],
  now = new Date(),
  max = CALENDAR_MAX_REELS,
): AssignedCalendarSlot[] {
  const existing = reels
    .map((reel) => (reel.scheduledFor ? Date.parse(reel.scheduledFor) : NaN))
    .filter((ms) => Number.isFinite(ms));
  const lastExisting = existing.length ? new Date(Math.max(...existing)) : null;
  const firstFree = nextSlotAfter(now);
  let cursor: Date | null = lastExisting && lastExisting.getTime() >= firstFree.getTime() ? lastExisting : null;

  const result: AssignedCalendarSlot[] = [];
  let assignedCount = existing.length;

  for (const reel of reels) {
    if (reel.scheduledFor) {
      result.push({ id: reel.id, scheduledFor: reel.scheduledFor, assigned: false });
      continue;
    }
    if (assignedCount >= max) continue;
    const slot = cursor ? later(slotAfter(cursor), firstFree) : firstFree;
    const iso = slot.toISOString();
    result.push({ id: reel.id, scheduledFor: iso, assigned: true });
    cursor = slot;
    assignedCount += 1;
  }
  return result;
}

/** Группирует слоты по гражданскому дню в Москве, для сетки календаря. */
export function groupSlotsByDay<T extends { scheduledFor: string }>(
  items: T[],
): { date: string; items: T[] }[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const d = mskDate(new Date(item.scheduledFor));
    const key = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, grouped]) => ({
      date,
      items: grouped.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor)),
    }));
}

export function formatSlotDay(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: CALENDAR_TIME_ZONE,
  });
}

export function formatSlotTime(iso: string, locale: string): string {
  return new Date(iso).toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: CALENDAR_TIME_ZONE,
  });
}

export function formatSlotStamp(iso: string, locale: string): string {
  return `${formatSlotDay(iso, locale)}, ${formatSlotTime(iso, locale)}`;
}
