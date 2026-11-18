/**
 * Раскладка готовых роликов по календарю.
 *
 *  Слоты — три времени в день в Europe/Moscow (UTC+3 круглый год, без перехода
 *  на летнее время). По умолчанию 09:00, 13:00 и 18:00; каждый пользователь может
 *  поменять их в «Календаре» (profiles.posting_slots, миграция 0015). Отдельной
 *  настройки таймзоны пока нет, поэтому не берём таймзону браузера: иначе слоты
 *  «поедут», если человек откроет кабинет из другой страны.
 *
 *  Первый свободный слот: сегодняшний, если его время ещё строго в будущем;
 *  иначе — следующий (если сейчас 18:01, это завтра в первый слот). Новые ролики
 *  дописываются после уже назначенных, дырки не заполняем, старые слоты не двигаем.
 *  Исключение: ролик, чьё время прошло, а в Instagram он так и не ушёл, встаёт
 *  на следующий свободный слот, чтобы в календаре не висело время «в прошлом».
 *  Смена времени слотов переносит только будущие и ещё не отправленные ролики —
 *  см. reslotCalendar.
 */
export const CALENDAR_TIME_ZONE = "Europe/Moscow";
/** Слоты по умолчанию (с ноября 2026). */
export const DEFAULT_SLOT_TIMES = ["09:00", "13:00", "18:00"] as const;
/** Прежние слоты по умолчанию: ролики, разложенные до смены, переносим на новые. */
export const LEGACY_SLOT_TIMES = ["07:00", "14:00", "19:00"] as const;
/** @deprecated оставлено для совместимости — то же, что DEFAULT_SLOT_TIMES. */
export const CALENDAR_SLOT_TIMES = DEFAULT_SLOT_TIMES;
export const CALENDAR_POSTS_PER_DAY = DEFAULT_SLOT_TIMES.length;
export const CALENDAR_MAX_REELS = 90;

/** Три времени HH:MM по возрастанию, без повторов. */
export type SlotTimes = readonly string[];

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export type SlotValidationError = "count" | "format" | "duplicate";

/** «9:5» → null, «9:05» → «09:05», «21:30» → «21:30». */
export function normalizeSlotTime(raw: string): string | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(raw);
  if (!m) return null;
  const value = `${m[1]!.padStart(2, "0")}:${m[2]}`;
  return HHMM.test(value) ? value : null;
}

/** Проверка ввода из настроек: ровно три разных времени HH:MM, на выходе — по возрастанию. */
export function validatePostingSlots(
  input: readonly string[],
): { ok: true; slots: string[] } | { ok: false; error: SlotValidationError } {
  if (input.length !== CALENDAR_POSTS_PER_DAY) return { ok: false, error: "count" };
  const normalized: string[] = [];
  for (const raw of input) {
    const value = normalizeSlotTime(raw);
    if (!value) return { ok: false, error: "format" };
    normalized.push(value);
  }
  const sorted = [...normalized].sort();
  if (new Set(sorted).size !== sorted.length) return { ok: false, error: "duplicate" };
  return { ok: true, slots: sorted };
}

/** Значение из базы → слоты; null, мусор или нет колонки (до миграции 0015) → по умолчанию. */
export function parsePostingSlots(raw: unknown): string[] {
  if (!Array.isArray(raw) || !raw.every((v) => typeof v === "string")) return [...DEFAULT_SLOT_TIMES];
  const checked = validatePostingSlots(raw as string[]);
  return checked.ok ? checked.slots : [...DEFAULT_SLOT_TIMES];
}

export function sameSlots(a: SlotTimes, b: SlotTimes): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Москва — постоянно UTC+3. */
const MSK_OFFSET_MS = 3 * 3600_000;

export type CalendarSlotReel = {
  id: string;
  scheduledFor: string | null;
  /**
   * Статус публикации. Если передан, ролик, чьё время уже прошло, а сам он так и
   * не ушёл в Instagram (не published и не scheduled), считается пропущенным и
   * встаёт на следующий свободный слот. Без статуса прошлое время не трогаем.
   */
  publishStatus?: string;
};

export type AssignedCalendarSlot = {
  id: string;
  scheduledFor: string;
  /** true, если слот только что назначили (ещё не было scheduledFor или время прошло). */
  assigned: boolean;
  /** Прежнее время, если пропущенный ролик переехал на новый слот. */
  movedFrom?: string;
};

/** Ролик стоит на прошедшем времени и так и не ушёл в Instagram. */
export function isMissedCalendarReel(reel: CalendarSlotReel, now = new Date()): boolean {
  if (!reel.scheduledFor || reel.publishStatus === undefined) return false;
  if ((LOCKED_PUBLISH_STATUSES as readonly string[]).includes(reel.publishStatus)) return false;
  const ms = Date.parse(reel.scheduledFor);
  return Number.isFinite(ms) && ms <= now.getTime();
}

type CivilDate = { year: number; month: number; day: number };

function mskDate(instant: Date): CivilDate {
  const msk = new Date(instant.getTime() + MSK_OFFSET_MS);
  return { year: msk.getUTCFullYear(), month: msk.getUTCMonth() + 1, day: msk.getUTCDate() };
}

function mskMinutes(instant: Date): number {
  const msk = new Date(instant.getTime() + MSK_OFFSET_MS);
  return msk.getUTCHours() * 60 + msk.getUTCMinutes();
}

function timeMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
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

function slotIndexAfterMinutes(minutes: number, slots: SlotTimes): number | null {
  for (let i = 0; i < slots.length; i += 1) {
    if (timeMinutes(slots[i]!) > minutes) return i;
  }
  return null;
}

/** Первый слот, который строго позже now. */
export function nextSlotAfter(now: Date, slots: SlotTimes = DEFAULT_SLOT_TIMES): Date {
  const date = mskDate(now);
  const todayIndex = slotIndexAfterMinutes(mskMinutes(now), slots);
  if (todayIndex !== null) return moscowSlotUtc(date, slots[todayIndex]!);
  return moscowSlotUtc(addDays(date, 1), slots[0]!);
}

/** Следующий слот строго после уже занятого времени (даже если оно в прошлом или не из сетки). */
export function slotAfter(instant: Date, slots: SlotTimes = DEFAULT_SLOT_TIMES): Date {
  const date = mskDate(instant);
  const idx = slotIndexAfterMinutes(mskMinutes(instant), slots);
  if (idx !== null) return moscowSlotUtc(date, slots[idx]!);
  return moscowSlotUtc(addDays(date, 1), slots[0]!);
}

function later(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}

/**
 * Назначает слоты роликам без scheduledFor и пропущенным (время прошло, а ролик
 * не ушёл в Instagram, см. isMissedCalendarReel). Остальные не меняет.
 * Порядок reels — порядок появления (сначала старые партии).
 * Лимит max — сколько роликов может стоять впереди (строго после now): прошлые
 * и опубликованные в него не входят, иначе после первой месячной партии новым
 * роликам места бы уже не было.
 */
export function assignCalendarSlots(
  reels: CalendarSlotReel[],
  now = new Date(),
  max = CALENDAR_MAX_REELS,
  slots: SlotTimes = DEFAULT_SLOT_TIMES,
): AssignedCalendarSlot[] {
  const nowMs = now.getTime();
  const missed = new Set(reels.filter((reel) => isMissedCalendarReel(reel, now)).map((reel) => reel.id));
  const existing = reels
    .filter((reel) => !missed.has(reel.id))
    .map((reel) => (reel.scheduledFor ? Date.parse(reel.scheduledFor) : NaN))
    .filter((ms) => Number.isFinite(ms));
  const lastExisting = existing.length ? new Date(Math.max(...existing)) : null;
  const firstFree = nextSlotAfter(now, slots);
  let cursor: Date | null = lastExisting && lastExisting.getTime() >= firstFree.getTime() ? lastExisting : null;

  const result: AssignedCalendarSlot[] = [];
  let ahead = existing.filter((ms) => ms > nowMs).length;

  for (const reel of reels) {
    if (reel.scheduledFor && !missed.has(reel.id)) {
      result.push({ id: reel.id, scheduledFor: reel.scheduledFor, assigned: false });
      continue;
    }
    if (ahead >= max) {
      // Места впереди нет: пропущенный ролик остаётся на старом времени, новый без слота.
      if (reel.scheduledFor) result.push({ id: reel.id, scheduledFor: reel.scheduledFor, assigned: false });
      continue;
    }
    const slot = cursor ? later(slotAfter(cursor, slots), firstFree) : firstFree;
    const iso = slot.toISOString();
    result.push(
      reel.scheduledFor
        ? { id: reel.id, scheduledFor: iso, assigned: true, movedFrom: reel.scheduledFor }
        : { id: reel.id, scheduledFor: iso, assigned: true },
    );
    cursor = slot;
    ahead += 1;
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

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Гражданская дата в Москве, YYYY-MM-DD. */
export function moscowDateKey(instant = new Date()): string {
  const d = mskDate(instant);
  return `${d.year}-${pad2(d.month)}-${pad2(d.day)}`;
}

/** Сдвигает гражданскую дату Москвы на целое число дней. */
export function shiftMoscowDateKey(dayKey: string, days: number): string {
  const [year, month, day] = dayKey.split("-").map(Number);
  const next = addDays({ year: year!, month: month!, day: day! }, days);
  return `${next.year}-${pad2(next.month)}-${pad2(next.day)}`;
}

/** Ролик стоит на слоте этой гражданской даты Москвы. */
export function scheduledOnMoscowDay(scheduledFor: string | null | undefined, dayKey: string): boolean {
  if (!scheduledFor) return false;
  const ms = Date.parse(scheduledFor);
  return Number.isFinite(ms) && moscowDateKey(new Date(ms)) === dayKey;
}

export function addCalendarMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

export function formatMonthTitle(year: number, month: number, locale: string): string {
  const raw = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const trimmed = raw.replace(/\s*г\.?\s*$/u, "").trim();
  return trimmed ? trimmed[0]!.toLocaleUpperCase(locale) + trimmed.slice(1) : raw;
}

export type MonthCell = {
  /** YYYY-MM-DD в Москве. */
  date: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
};

/**
 * Сетка месяца, неделя с понедельника. Ячейки соседних месяцев добивают первую
 * и последнюю недели, как в виджете календаря iOS.
 */
export function monthCells(year: number, month: number, today = moscowDateKey()): MonthCell[] {
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const mondayOffset = (firstWeekday + 6) % 7;
  const start = addDays({ year, month, day: 1 }, -mondayOffset);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastWeekday = new Date(Date.UTC(year, month - 1, lastDay)).getUTCDay();
  const sundayOffset = lastWeekday === 0 ? 0 : 7 - lastWeekday;
  const total = mondayOffset + lastDay + sundayOffset;
  const cells: MonthCell[] = [];
  for (let i = 0; i < total; i += 1) {
    const d = addDays(start, i);
    const date = `${d.year}-${pad2(d.month)}-${pad2(d.day)}`;
    const weekday = new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
    cells.push({
      date,
      day: d.day,
      inMonth: d.year === year && d.month === month,
      isToday: date === today,
      isWeekend: weekday === 0 || weekday === 6,
    });
  }
  return cells;
}

/** Номер слота (0, 1, 2) по времени публикации; null, если время не из сетки slots. */
export function slotIndexOf(iso: string, slots: SlotTimes = DEFAULT_SLOT_TIMES): number | null {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return null;
  const minutes = mskMinutes(instant);
  const idx = slots.findIndex((time) => timeMinutes(time) === minutes);
  return idx >= 0 ? idx : null;
}

/** Статусы, при которых ролик уже ушёл в Zernio (или опубликован) — его время не трогаем. */
export const LOCKED_PUBLISH_STATUSES = ["published", "scheduled"] as const;

export type ReslotReel = { id: string; scheduledFor: string | null; publishStatus: string };
export type ReslotChange = { id: string; from: string; to: string };

/**
 * Перенос роликов при смене времени слотов.
 *
 *  Переносим только ролики, которые (1) ещё не отправлены в Zernio и не опубликованы,
 *  (2) стоят строго в будущем и (3) стоят ровно на одном из старых слотов from.
 *  Ролик остаётся в тот же день и на том же по счёту слоте: 2-й старый → 2-й новый.
 *  Так сохраняются и порядок, и максимум три ролика в день.
 *
 *  День переносим целиком или не трогаем вовсе: если хоть одно новое время в этот
 *  день уже прошло (бывает только сегодня) или совпало со временем ролика, который
 *  остаётся на месте (опубликован, уже в Zernio), весь день остаётся на старом
 *  времени — так не бывает двух роликов на одну минуту и ролика «в прошлом».
 *  Прошлое, отправленное в Zernio и время вне старой сетки не меняем никогда.
 */
export function reslotCalendar(
  reels: ReslotReel[],
  from: SlotTimes,
  to: SlotTimes,
  now = new Date(),
): ReslotChange[] {
  if (sameSlots(from, to) || from.length !== to.length) return [];
  const nowMs = now.getTime();
  const days = new Map<string, ReslotReel[]>();
  for (const reel of reels) {
    if (!reel.scheduledFor) continue;
    const instant = new Date(reel.scheduledFor);
    if (Number.isNaN(instant.getTime())) continue;
    const key = moscowDateKey(instant);
    const list = days.get(key) ?? [];
    list.push(reel);
    days.set(key, list);
  }
  const changes: ReslotChange[] = [];
  for (const dayReels of days.values()) {
    const plan: ReslotChange[] = [];
    const staying = new Set<number>();
    for (const reel of dayReels) {
      const instant = new Date(reel.scheduledFor!);
      const locked = (LOCKED_PUBLISH_STATUSES as readonly string[]).includes(reel.publishStatus);
      const idx = slotIndexOf(reel.scheduledFor!, from);
      if (locked || instant.getTime() <= nowMs || idx === null) {
        staying.add(instant.getTime());
        continue;
      }
      const next = moscowSlotUtc(mskDate(instant), to[idx]!);
      plan.push({ id: reel.id, from: reel.scheduledFor!, to: next.toISOString() });
    }
    const safe = plan.every((c) => {
      const ms = Date.parse(c.to);
      return ms > nowMs && !staying.has(ms);
    });
    if (!safe) continue;
    for (const c of plan) if (Date.parse(c.to) !== Date.parse(c.from)) changes.push(c);
  }
  return changes;
}

/**
 * Все переносы при смене слотов. Если раньше своих слотов не было (NULL),
 * ролики могли остаться на старой сетке 07:00 / 14:00 / 19:00 — сначала
 * переводим их на текущие по умолчанию, потом на новые.
 */
export function planSlotChange(
  reels: ReslotReel[],
  previous: SlotTimes | null,
  next: SlotTimes,
  now = new Date(),
): ReslotChange[] {
  const start = new Map(reels.map((r) => [r.id, r.scheduledFor]));
  let current = reels;
  const steps: [SlotTimes, SlotTimes][] = previous
    ? [[previous, next]]
    : [
        [LEGACY_SLOT_TIMES, DEFAULT_SLOT_TIMES],
        [DEFAULT_SLOT_TIMES, next],
      ];
  for (const [from, to] of steps) {
    const changes = new Map(reslotCalendar(current, from, to, now).map((c) => [c.id, c.to]));
    current = current.map((r) => (changes.has(r.id) ? { ...r, scheduledFor: changes.get(r.id)! } : r));
  }
  const result: ReslotChange[] = [];
  for (const r of current) {
    const from = start.get(r.id);
    if (from && r.scheduledFor && Date.parse(from) !== Date.parse(r.scheduledFor)) {
      result.push({ id: r.id, from, to: r.scheduledFor });
    }
  }
  return result;
}

/** «09:00, 13:00 и 18:00» / «09:00, 13:00 and 18:00». */
export function formatSlotList(slots: SlotTimes, and: string): string {
  if (slots.length <= 1) return slots.join("");
  return `${slots.slice(0, -1).join(", ")} ${and} ${slots.at(-1)}`;
}
