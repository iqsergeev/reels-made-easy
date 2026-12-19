/** «Медиаплан» и «Мой контент»: чистые функции поверх роликов календаря (без запросов к серверу). */
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { isPublishedReel } from "@/lib/ready-archive";
import { moscowDateKey, shiftMoscowDateKey } from "@/lib/calendar-slots";
import { sortLibraryByCreatedAt } from "@/lib/library-groups";

/** Площадки во вкладках медиаплана: только те, куда кабинет реально публикует. */
export const PLAN_PLATFORMS = ["instagram", "tiktok"] as const;
export type PlanPlatform = (typeof PLAN_PLATFORMS)[number];
export type PlanTab = "all" | PlanPlatform;

/**
 * Состояние ролика для бейджа: вышел, стоит в очереди сети, ждёт слота, ошибка, время прошло,
 * или подтверждён, но слота ещё нет («Ещё не в плане»).
 */
export type PlanStatus = "published" | "queued" | "planned" | "failed" | "missed" | "unplanned";

type Item = Pick<CabinetCalendarItem, "scheduledFor" | "publishStatus" | "publications" | "kind"> & {
  createdAt?: string;
};

function ms(iso: string | null | undefined): number {
  const v = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(v) ? v : NaN;
}

export function planStatus(item: Item, nowMs: number): PlanStatus {
  if (isPublishedReel(item)) return "published";
  const pubs = (item.publications ?? []).filter((p) => p.status !== "none");
  if (
    item.publishStatus === "scheduled" ||
    pubs.some((p) => p.status === "scheduled" || p.status === "publishing")
  ) {
    return "queued";
  }
  if (item.publishStatus === "failed" || pubs.some((p) => p.status === "failed")) return "failed";
  if (!item.scheduledFor) return "unplanned";
  const at = ms(item.scheduledFor);
  if (Number.isFinite(at) && at <= nowMs) return "missed";
  return "planned";
}

/** Ролик ещё впереди: ждёт своего слота или уже стоит в очереди сети. */
export function isInPlan(item: Item, nowMs: number): boolean {
  const s = planStatus(item, nowMs);
  return s === "planned" || s === "queued";
}

/**
 * Площадки ролика: куда он ушёл или уходит (строки публикаций), а если в сети ещё не отправлялся -
 * подключённые Instagram и TikTok, туда его выложит автопилот или кнопка «Опубликовать».
 */
export function itemPlatforms(item: Item, connected: readonly PlanPlatform[]): PlanPlatform[] {
  const pubs = (item.publications ?? []).filter((p) => p.status !== "none");
  const own = PLAN_PLATFORMS.filter((pl) => pubs.some((p) => p.platform === pl));
  if (pubs.length) return own;
  if (isPublishedReel(item)) return [];
  return [...connected];
}

export function matchesTab(item: Item, tab: PlanTab, connected: readonly PlanPlatform[]): boolean {
  if (tab === "all") return true;
  return itemPlatforms(item, connected).includes(tab);
}

/** Понедельник недели, в которую попадает день (YYYY-MM-DD по Москве). */
export function weekStartKey(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const wd = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay(); // 0 - воскресенье
  return shiftMoscowDateKey(dayKey, -((wd + 6) % 7));
}

export function weekDays(startKey: string): string[] {
  return Array.from({ length: 7 }, (_, i) => shiftMoscowDateKey(startKey, i));
}

export function dayKeyOf(iso: string): string | null {
  const at = ms(iso);
  return Number.isFinite(at) ? moscowDateKey(new Date(at)) : null;
}

/** Сколько роликов выходит в каждый день недели (все или в одну площадку). */
export function countByDay<T extends Item>(
  items: readonly T[],
  days: readonly string[],
  filter: (item: T) => boolean = () => true,
): number[] {
  const index = new Map(days.map((d, i) => [d, i]));
  const out = days.map(() => 0);
  for (const item of items) {
    if (!filter(item)) continue;
    const key = dayKeyOf(item.scheduledFor);
    const i = key ? index.get(key) : undefined;
    if (i !== undefined) out[i]! += 1;
  }
  return out;
}

/**
 * Выходы ролика: по одной на каждую площадку (Instagram и TikTok считаются отдельно).
 * Если площадок ещё нет (аккаунты не подключены и публикаций нет) - 0.
 */
export function placementCount(item: Item, connected: readonly PlanPlatform[]): number {
  return itemPlatforms(item, connected).length;
}

/**
 * Сумма выходов по площадкам. Если ни у одного ролика площадок нет -
 * число самих роликов, чтобы сетка не обнулялась до подключения аккаунтов.
 */
export function countPlacements<T extends Item>(
  items: readonly T[],
  connected: readonly PlanPlatform[],
  filter: (item: T) => boolean = () => true,
): number {
  const subset = items.filter(filter);
  const placements = subset.reduce((n, it) => n + placementCount(it, connected), 0);
  return placements > 0 ? placements : subset.length;
}

/**
 * Счётчик вкладки и карточек: на «Все» - сумма выходов по площадкам,
 * на Instagram или TikTok - число выходов только на этой площадке
 * (один ролик, который идёт в обе сети, даёт 1, а не 2).
 */
export function countForTab<T extends Item>(
  items: readonly T[],
  connected: readonly PlanPlatform[],
  tab: PlanTab,
  filter: (item: T) => boolean = () => true,
): number {
  const subset = items.filter((it) => filter(it) && matchesTab(it, tab, connected));
  return tab === "all" ? countPlacements(subset, connected) : subset.length;
}

/** Строка «Всего» в сетке: сумма выходов по площадкам за каждый день. */
export function countAllByDay<T extends Item>(
  items: readonly T[],
  days: readonly string[],
  connected: readonly PlanPlatform[],
): number[] {
  const rows = PLAN_PLATFORMS.map((pl) =>
    countByDay(items, days, (it) => itemPlatforms(it, connected).includes(pl)),
  );
  const summed = days.map((_, i) => rows.reduce((n, row) => n + row[i]!, 0));
  return summed.some((n) => n > 0) ? summed : countByDay(items, days);
}

/** Ближайший выход: самый ранний ролик в плане со временем впереди. */
export function nextOut<T extends Item>(items: readonly T[], nowMs: number): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (!isInPlan(item, nowMs)) continue;
    const at = ms(item.scheduledFor);
    if (!Number.isFinite(at) || at <= nowMs) continue;
    if (!best || at < ms(best.scheduledFor)) best = item;
  }
  return best;
}

/** Последний ролик в плане - до какого дня план расписан. */
export function lastOut<T extends Item>(items: readonly T[], nowMs: number): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (!isInPlan(item, nowMs)) continue;
    if (!best || ms(item.scheduledFor) > ms(best.scheduledFor)) best = item;
  }
  return best;
}

/** Ролики в плане по дням, от ближайшего. */
export function planByDay<T extends Item>(
  items: readonly T[],
  nowMs: number,
): { date: string; items: T[] }[] {
  const map = new Map<string, T[]>();
  for (const item of [...items]
    .filter((it) => isInPlan(it, nowMs))
    .sort((a, b) => ms(a.scheduledFor) - ms(b.scheduledFor))) {
    const key = dayKeyOf(item.scheduledFor);
    if (!key) continue;
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({ date, items: list }));
}

/** Время выхода опубликованного ролика: дата публикации сети, иначе слот. */
export function publishedAtMs(item: Item): number {
  const times = (item.publications ?? [])
    .filter((p) => p.status === "published")
    .map((p) => ms(p.publishedAt || p.scheduledFor))
    .filter(Number.isFinite);
  return times.length ? Math.max(...times) : ms(item.scheduledFor);
}

/**
 * «Как встанет в ленте»: сетка профиля, новые сверху. Сверху - то, что ещё выйдет (самое позднее первым),
 * ниже - уже вышедшие ролики, тоже от новых к старым.
 */
export function feedOrder<T extends Item>(items: readonly T[], nowMs: number, limit = 12): T[] {
  const planned = items
    .filter((it) => isInPlan(it, nowMs))
    .sort((a, b) => ms(b.scheduledFor) - ms(a.scheduledFor));
  const published = items
    .filter((it) => isPublishedReel(it))
    .sort((a, b) => publishedAtMs(b) - publishedAtMs(a));
  return [...planned, ...published].slice(0, limit);
}

/** «через 12 ч 16 мин» без секунд; меньше минуты - «через минуту». */
export function countdownParts(deltaMs: number): { days: number; hours: number; minutes: number } {
  const total = Math.max(0, Math.round(deltaMs / 60000));
  return {
    days: Math.floor(total / 1440),
    hours: Math.floor((total % 1440) / 60),
    minutes: total % 60,
  };
}

/** Фильтры «Моего контента». */
export const LIBRARY_FILTERS = ["all", "planned", "unplanned", "published", "failed", "reach", "cuts"] as const;
export type LibraryFilter = (typeof LIBRARY_FILTERS)[number];
/** Эти фильтры показываем только когда в них что-то есть. */
export const OPTIONAL_LIBRARY_FILTERS: readonly LibraryFilter[] = ["unplanned", "failed", "reach", "cuts"];

export function matchesLibraryFilter(item: Item, filter: LibraryFilter, nowMs: number): boolean {
  switch (filter) {
    case "all":
      return true;
    case "planned":
      return isInPlan(item, nowMs);
    case "unplanned":
      return planStatus(item, nowMs) === "unplanned";
    case "published":
      return planStatus(item, nowMs) === "published";
    case "failed": {
      const s = planStatus(item, nowMs);
      return s === "failed" || s === "missed";
    }
    case "reach":
      return item.kind === "reach";
    case "cuts":
      return item.kind === "cuts";
  }
}

export function libraryCounts(
  items: readonly Item[],
  nowMs: number,
): Record<LibraryFilter, number> {
  const out = Object.fromEntries(LIBRARY_FILTERS.map((f) => [f, 0])) as Record<
    LibraryFilter,
    number
  >;
  for (const item of items)
    for (const f of LIBRARY_FILTERS) if (matchesLibraryFilter(item, f, nowMs)) out[f] += 1;
  return out;
}

/** Библиотека: от новых к старым по дате сборки (локальные дни считает UI). */
export function sortLibrary<T extends Item & { id?: string }>(items: readonly T[], _nowMs?: number): T[] {
  return sortLibraryByCreatedAt(items);
}

/** Ключ кэша просмотров: пост Zernio и сеть. */
export function viewsKey(zernioPostId: string, platform: string): string {
  return `${zernioPostId}:${platform}`;
}

/** Просмотры ролика из кэша «Статистики»: сумма по сетям, где цифра есть; null - данных нет. */
export function itemViews(item: Item, views: ReadonlyMap<string, number>): number | null {
  let sum = 0;
  let any = false;
  for (const p of item.publications ?? []) {
    if (p.status !== "published" || !p.zernioPostId) continue;
    const v = views.get(viewsKey(p.zernioPostId, p.platform));
    if (typeof v === "number") {
      sum += v;
      any = true;
    }
  }
  return any ? sum : null;
}

/** Опубликованные посты ролика для запроса просмотров. */
export function publishedPostKeys(
  items: readonly Item[],
): { zernioPostId: string; platform: string }[] {
  const out = new Map<string, { zernioPostId: string; platform: string }>();
  for (const item of items) {
    for (const p of item.publications ?? []) {
      if (p.status === "published" && p.zernioPostId)
        out.set(viewsKey(p.zernioPostId, p.platform), {
          zernioPostId: p.zernioPostId,
          platform: p.platform,
        });
    }
  }
  return [...out.values()];
}

/**
 * Переносит запланированный ролик на другой день по Москве (YYYY-MM-DD),
 * сохраняя его текущее время ЧЧ:ММ по Москве (или fallbackTime, если исходное время невалидно).
 */
export function moveScheduledToDay(
  scheduledForIso: string | null | undefined,
  targetDayKey: string,
  fallbackTime = "12:00",
): string {
  let hhmm = fallbackTime;
  const parsed = scheduledForIso ? Date.parse(scheduledForIso) : NaN;
  if (Number.isFinite(parsed)) {
    const msk = new Date(parsed + 3 * 3600 * 1000);
    const hh = String(msk.getUTCHours()).padStart(2, "0");
    const mm = String(msk.getUTCMinutes()).padStart(2, "0");
    hhmm = `${hh}:${mm}`;
  }
  const next = new Date(`${targetDayKey}T${hhmm}:00+03:00`);
  return Number.isFinite(next.getTime()) ? next.toISOString() : new Date(`${targetDayKey}T12:00:00+03:00`).toISOString();
}
