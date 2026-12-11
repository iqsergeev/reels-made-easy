/** Группировка роликов «Моего контента» по дню создания в локальном времени пользователя. */

export type LibraryCreatedItem = {
  id?: string;
  createdAt?: string;
  scheduledFor?: string;
};

export type LibraryDayKind = "today" | "yesterday" | "date";

export type LibraryDayGroup<T> = {
  dayKey: string;
  kind: LibraryDayKind;
  label: string;
  items: T[];
};

/** Дата сборки ролика: createdAt, иначе слот, иначе 0. */
export function libraryCreatedMs(item: LibraryCreatedItem): number {
  const raw =
    item.createdAt && Number.isFinite(Date.parse(item.createdAt))
      ? item.createdAt
      : item.scheduledFor;
  const n = Date.parse(raw ?? "");
  return Number.isFinite(n) ? n : 0;
}

/** Новые сверху, при одной дате - по id. */
export function sortLibraryByCreatedAt<T extends LibraryCreatedItem>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const d = libraryCreatedMs(b) - libraryCreatedMs(a);
    if (d !== 0) return d;
    return String(a.id ?? "").localeCompare(String(b.id ?? ""));
  });
}

/** Календарный день YYYY-MM-DD в указанной зоне; без зоны - локальное время. */
export function libraryDayKey(atMs: number, timeZone?: string): string {
  if (!Number.isFinite(atMs) || atMs <= 0) return "0000-00-00";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(atMs));
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${d}`;
}

export function shiftLibraryDayKey(dayKey: string, delta: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  if (!y || !m || !d) return dayKey;
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

export function libraryDayKind(dayKey: string, nowMs: number, timeZone?: string): LibraryDayKind {
  const today = libraryDayKey(nowMs, timeZone);
  if (dayKey === today) return "today";
  if (dayKey === shiftLibraryDayKey(today, -1)) return "yesterday";
  return "date";
}

/** «4 декабря» / «December 4»; другой год - с годом, без «г.». */
export function formatLibraryDayDate(
  dayKey: string,
  nowMs: number,
  locale: string,
  timeZone?: string,
): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  if (!y || !m || !d) return dayKey;
  const at = new Date(Date.UTC(y, m - 1, d, 12));
  const nowYear = Number(libraryDayKey(nowMs, timeZone).slice(0, 4));
  const sameYear = y === nowYear;
  let label = at.toLocaleDateString(locale, {
    day: "numeric",
    month: "long",
    year: sameYear ? undefined : "numeric",
    timeZone: "UTC",
  });
  label = label.replace(/\s*г\.?\s*$/u, "");
  return label;
}

export function formatLibraryDayLabel(
  dayKey: string,
  nowMs: number,
  options: { locale: string; todayLabel: string; yesterdayLabel: string; timeZone?: string },
): string {
  const kind = libraryDayKind(dayKey, nowMs, options.timeZone);
  if (kind === "today") return options.todayLabel;
  if (kind === "yesterday") return options.yesterdayLabel;
  return formatLibraryDayDate(dayKey, nowMs, options.locale, options.timeZone);
}

/**
 * Группы по локальному дню в порядке уже отсортированного списка.
 * Один день - один заголовок: при догрузке передавай уже видимый срез, а не новые страницы отдельно.
 */
export function groupLibraryByCreatedDay<T extends LibraryCreatedItem>(
  items: readonly T[],
  options: {
    nowMs: number;
    locale: string;
    todayLabel: string;
    yesterdayLabel: string;
    timeZone?: string;
  },
): LibraryDayGroup<T>[] {
  const groups: LibraryDayGroup<T>[] = [];
  for (const item of items) {
    const dayKey = libraryDayKey(libraryCreatedMs(item), options.timeZone);
    const last = groups[groups.length - 1];
    if (last && last.dayKey === dayKey) {
      last.items.push(item);
      continue;
    }
    groups.push({
      dayKey,
      kind: libraryDayKind(dayKey, options.nowMs, options.timeZone),
      label: formatLibraryDayLabel(dayKey, options.nowMs, options),
      items: [item],
    });
  }
  return groups;
}
