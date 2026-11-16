/** Дата открытого дня в «Календаре»: ?day=YYYY-MM-DD по Москве. */

export const CALENDAR_DAY_PARAM = "day";

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Настоящая гражданская дата YYYY-MM-DD, без 31 ноября и прочих несуществующих дней. */
export function isCalendarDayKey(value: string): boolean {
  const m = DAY_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() + 1 === month && dt.getUTCDate() === day;
}

/** Читает ?day=YYYY-MM-DD. Неизвестное или пустое значение — день не открыт. */
export function parseCalendarDay(search: string): string | null {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const value = new URLSearchParams(raw).get(CALENDAR_DAY_PARAM);
  return value && isCalendarDayKey(value) ? value : null;
}

/** Собирает новый search: без дня параметр убираем, остальные (?studio= и т.д.) сохраняем. */
export function calendarDaySearch(search: string, day: string | null): string {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  const q = new URLSearchParams(raw);
  if (day && isCalendarDayKey(day)) q.set(CALENDAR_DAY_PARAM, day);
  else q.delete(CALENDAR_DAY_PARAM);
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}
