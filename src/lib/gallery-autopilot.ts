/** Автопилот «Роликов с заголовками»: чистые правила выбора файлов, кодовых слов и буфера на завтра.
 *
 *  Когда включён: все свободные подложки (новые и уже загруженные, ещё не ушедшие
 *  в ролик, не из воронки) собираются сами - один хук на подложку, пачками до
 *  UPLOAD_MAX. Держим запас на завтра: столько роликов, сколько слотов публикации
 *  в день. Когда выключен, сборка и автопубликация ждут ручного действия.
 */
import { isFunnelSourcePath } from "./funnel-clean";
import { isOwnBackingPath } from "./reach-section";
import { UPLOAD_MAX } from "./upload-limits";
import { moscowDateKey, scheduledOnMoscowDay, shiftMoscowDateKey } from "./calendar-slots";
import { parseCodeWordMode, type CodeWordMode } from "./code-words";
import { normalizeCodeWord, optionalReward } from "./hook-text";

export const AUTOPILOT_STATUSES = ["pending", "running", "done", "skipped", "failed"] as const;
export type AutopilotStatus = (typeof AUTOPILOT_STATUSES)[number];

/** Сколько роликов собираем за один серверный заход (как ручная сборка). */
export const AUTOPILOT_CHUNK = UPLOAD_MAX;

/** «Зависший» running можно взять снова, если запрос оборвался. */
export const AUTOPILOT_STALE_MS = 10 * 60 * 1000;

export function isAutopilotStatus(value: unknown): value is AutopilotStatus {
  return typeof value === "string" && (AUTOPILOT_STATUSES as readonly string[]).includes(value);
}

/** Подложка из библиотеки, не из воронки нового пользователя. */
export function isAutopilotSourcePath(userId: string, path: string): boolean {
  return isOwnBackingPath(userId, path) && !isFunnelSourcePath(userId, path);
}

/** Занят другой сборкой прямо сейчас (свежий running). already-used проверяется отдельно по пути. */
export function isBlockedAutopilotStatus(status: string | null | undefined, startedAt: string | null | undefined, now = Date.now()): boolean {
  if (status !== "running") return false;
  if (!startedAt) return true;
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started)) return true;
  return now - started < AUTOPILOT_STALE_MS;
}

/** Можно ли взять этот файл в автосборку, если его ещё нет в ролике. */
export function canResumeAutopilotStatus(status: string | null | undefined, startedAt: string | null | undefined, now = Date.now()): boolean {
  return !isBlockedAutopilotStatus(status, startedAt, now);
}

export type AutopilotItem = { path: string };

/**
 * Файлы, которые автопилот может взять: свои, не из воронки, ещё не использованы
 * в ролике и не заняты другой сборкой. order сохраняется.
 */
export function eligibleAutopilotItems<T extends AutopilotItem>(args: {
  userId: string;
  items: readonly T[];
  usedPaths: ReadonlySet<string>;
  statusOf: (path: string) => { status: string | null; startedAt: string | null } | undefined;
  now?: number;
}): T[] {
  const now = args.now ?? Date.now();
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of args.items) {
    if (seen.has(item.path) || args.usedPaths.has(item.path)) continue;
    if (!isAutopilotSourcePath(args.userId, item.path)) continue;
    const row = args.statusOf(item.path);
    if (row && isBlockedAutopilotStatus(row.status, row.startedAt, now)) continue;
    seen.add(item.path);
    out.push(item);
  }
  return out;
}

/** Берём не больше room файлов (лимит демо и размер пачки). */
export function takeAutopilotChunk<T>(items: readonly T[], room: number): { take: T[]; leftover: number } {
  const cap = Math.max(0, Math.min(AUTOPILOT_CHUNK, room));
  const take = items.slice(0, cap);
  return { take, leftover: Math.max(0, items.length - take.length) };
}

/**
 * Кодовые слова для автопилота: сохранённый режим, кроме «своё на каждый» -
 * без поштучного ввода слов собираем без кодового слова. Пустой single
 * получает то же значение по умолчанию, что и ручная сборка.
 */
export function codeWordsForAutopilot(
  mode: CodeWordMode | unknown,
  savedWord: string | null | undefined,
  savedReward: string | null | undefined,
  count: number,
): { mode: CodeWordMode; words: string[]; rewards: string[] } {
  const parsed = parseCodeWordMode(mode);
  const effective: CodeWordMode = parsed === "per_reel" ? "none" : parsed;
  if (effective === "none" || count < 1) {
    return { mode: effective, words: Array.from({ length: count }, () => ""), rewards: Array.from({ length: count }, () => "") };
  }
  const word = normalizeCodeWord(savedWord);
  const reward = optionalReward(savedReward ?? "");
  return {
    mode: effective,
    words: Array.from({ length: count }, () => word),
    rewards: Array.from({ length: count }, () => (word ? reward : "")),
  };
}

export function autopilotRoom(args: { active: boolean; remainingDemo: number }): number {
  if (args.active) return AUTOPILOT_CHUNK;
  return Math.max(0, Math.min(AUTOPILOT_CHUNK, args.remainingDemo));
}

export type TomorrowBuffer = {
  todayKey: string;
  tomorrowKey: string;
  slotsPerDay: number;
  scheduledToday: number;
  scheduledTomorrow: number;
  /** Сколько ещё роликов нужно на сегодня, прежде чем наполнять завтра. */
  todayNeed: number;
  /** Уже стоят на завтра плюс конвейер, который дойдёт до завтра. */
  tomorrowReady: number;
  /** Сколько ещё не хватает до полного завтрашнего дня. */
  tomorrowNeed: number;
  /** Сколько роликов собрать сейчас: добить сегодня и полный буфер на завтра. */
  assemble: number;
};

/**
 * Буфер на один день вперёд: после сегодняшних слотов всегда должны быть
 * готовы (или уже в работе) ролики на все завтрашние слоты пользователя.
 */
export function tomorrowBuffer(args: {
  now?: Date;
  slotsPerDay: number;
  scheduledFor: readonly (string | null | undefined)[];
  /** Ролики в очереди, в монтаже или готовые без слота - они займут ближайшие свободные. */
  inPipeline?: number;
}): TomorrowBuffer {
  const now = args.now ?? new Date();
  const slotsPerDay = Math.max(0, Math.floor(args.slotsPerDay));
  const todayKey = moscowDateKey(now);
  const tomorrowKey = shiftMoscowDateKey(todayKey, 1);
  const scheduledToday = args.scheduledFor.filter((value) => scheduledOnMoscowDay(value, todayKey)).length;
  const scheduledTomorrow = args.scheduledFor.filter((value) => scheduledOnMoscowDay(value, tomorrowKey)).length;
  const todayNeed = Math.max(0, slotsPerDay - scheduledToday);
  const pipeline = Math.max(0, args.inPipeline ?? 0);
  const pipelineForTomorrow = Math.max(0, pipeline - todayNeed);
  const tomorrowReady = scheduledTomorrow + pipelineForTomorrow;
  const tomorrowNeed = Math.max(0, slotsPerDay - tomorrowReady);
  const assemble = todayNeed + tomorrowNeed;
  return {
    todayKey,
    tomorrowKey,
    slotsPerDay,
    scheduledToday,
    scheduledTomorrow,
    todayNeed,
    tomorrowReady: Math.min(slotsPerDay, tomorrowReady),
    tomorrowNeed,
    assemble,
  };
}

/** Сколько свободных подложек не хватает, чтобы закрыть буфер. */
export function backingShortage(assemble: number, freeBackings: number): number {
  return Math.max(0, assemble - Math.max(0, freeBackings));
}

