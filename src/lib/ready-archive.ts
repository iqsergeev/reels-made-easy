/** Опубликованные ролики в «Архиве» и группировка свежих/старых в «Роликах с заголовками». */
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { moscowDateKey, shiftMoscowDateKey } from "@/lib/calendar-slots";
import type { PlatformPublication } from "@/lib/publish-status";

export const OLDER_PAGE_SIZE = 5;

export type ReelPublishView = {
  publishStatus?: string;
  publications?: PlatformPublication[];
  scheduledFor?: string;
  createdAt?: string;
};

/** Ролик уже вышел хотя бы в одну сеть - его место в «Архиве», не в основном списке. */
export function isPublishedReel(item: ReelPublishView): boolean {
  if (item.publishStatus === "published") return true;
  return (item.publications ?? []).some((row) => row.status === "published");
}

/** Когда ролик вышел: дата публикации сети, иначе слот или дата готовности. */
export function publishedStamp(item: ReelPublishView): string | null {
  const times = (item.publications ?? [])
    .filter((row) => row.status === "published")
    .map((row) => row.publishedAt || row.scheduledFor)
    .filter((value): value is string => typeof value === "string" && Number.isFinite(Date.parse(value)));
  if (times.length) {
    return times.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;
  }
  if (item.scheduledFor && Number.isFinite(Date.parse(item.scheduledFor))) return item.scheduledFor;
  if (item.createdAt && Number.isFinite(Date.parse(item.createdAt))) return item.createdAt;
  return null;
}

export function splitLibraryItems<T extends ReelPublishView>(items: readonly T[]): { ready: T[]; archive: T[] } {
  const ready: T[] = [];
  const archive: T[] = [];
  for (const item of items) {
    if (isPublishedReel(item)) archive.push(item);
    else ready.push(item);
  }
  return { ready, archive };
}

/** Дата готовности ролика: когда собрали, не слот публикации. */
export function reelReadyAt(item: { createdAt?: string; scheduledFor?: string }): string {
  if (item.createdAt && Number.isFinite(Date.parse(item.createdAt))) return item.createdAt;
  if (item.scheduledFor && Number.isFinite(Date.parse(item.scheduledFor))) return item.scheduledFor;
  return "";
}

/**
 * Сегодня и вчера по Москве - свежие (слайдер); старше двух дней - в свёрнутый блок.
 * Без даты считаем свежим, чтобы новый ролик не прятался.
 */
export function splitRecentAndOlder<T extends { createdAt?: string; scheduledFor?: string }>(
  items: readonly T[],
  now?: Date,
): { recent: T[]; older: T[] } {
  const today = moscowDateKey(now);
  const yesterday = shiftMoscowDateKey(today, -1);
  const recent: T[] = [];
  const older: T[] = [];
  for (const item of items) {
    const at = reelReadyAt(item);
    if (!at) {
      recent.push(item);
      continue;
    }
    const key = moscowDateKey(new Date(Date.parse(at)));
    if (key === today || key === yesterday) recent.push(item);
    else older.push(item);
  }
  const byReady = (a: T, b: T) => Date.parse(reelReadyAt(b) || "0") - Date.parse(reelReadyAt(a) || "0");
  recent.sort(byReady);
  older.sort(byReady);
  return { recent, older };
}

export function olderPageCount(total: number, pageSize = OLDER_PAGE_SIZE): number {
  if (total <= 0) return 0;
  return Math.ceil(total / pageSize);
}

/** Страница с 1. Выход за край прижимается к первой или последней. */
export function sliceOlderPage<T>(items: readonly T[], page: number, pageSize = OLDER_PAGE_SIZE): T[] {
  const pages = olderPageCount(items.length, pageSize);
  if (!pages) return [];
  const safe = Math.min(Math.max(1, page), pages);
  const start = (safe - 1) * pageSize;
  return items.slice(start, start + pageSize) as T[];
}

export function sortArchiveItems<T extends ReelPublishView>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const ta = Date.parse(publishedStamp(a) ?? "0");
    const tb = Date.parse(publishedStamp(b) ?? "0");
    return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
  });
}

export function sortReadyItems(items: readonly CabinetCalendarItem[]): CabinetCalendarItem[] {
  return [...items].sort((a, b) => Date.parse(b.scheduledFor) - Date.parse(a.scheduledFor));
}
