/** Автопилот «Роликов с заголовками»: чистые правила выбора файлов, кодовых слов и буфера на завтра.
 *
 *  Когда включён: подложки из библиотеки (не из воронки) идут по кругу в порядке
 *  загрузки: 1, 2, 3, 1, 2, 3. Курсор пользователя помнит, на ком остановились;
 *  новые файлы встают в конец круга, битые пропускаем. Каждый новый заход той же
 *  подложки получает новый хук, если есть неиспользованный. Пачками до UPLOAD_MAX.
 *  Держим запас на завтра по числу слотов. Подсказка «загрузи подложку» - только
 *  когда в библиотеке ни одной. Когда выключен, сборка и автопубликация ждут руки.
 */
import { isFunnelSourcePath } from "./funnel-clean";
import { isOwnBackingPath } from "./reach-section";
import { UPLOAD_MAX } from "./upload-limits";
import { DEFAULT_SLOT_TIMES, moscowDateKey, moscowSlotUtc, scheduledOnMoscowDay, shiftMoscowDateKey } from "./calendar-slots";
import { parseCodeWordMode, type CodeWordMode } from "./code-words";
import { normalizeCodeWord, optionalReward } from "./hook-text";

/** «2026-11-24» → гражданская дата для moscowSlotUtc. */
function civilFromKey(key: string): { year: number; month: number; day: number } {
  const [year, month, day] = key.split("-").map(Number);
  return { year: year!, month: month!, day: day! };
}

export const AUTOPILOT_STATUSES = ["pending", "running", "done", "skipped", "failed"] as const;
export type AutopilotStatus = (typeof AUTOPILOT_STATUSES)[number];

/** Сколько роликов собираем за один серверный заход (как ручная сборка). */
export const AUTOPILOT_CHUNK = UPLOAD_MAX;

/** «Зависший» running можно взять снова, если запрос оборвался. */
export const AUTOPILOT_STALE_MS = 10 * 60 * 1000;

/**
 * Бюджет AI внутри одного серверного захода автопилота.
 * Изолят/edge обрывает запрос примерно через 40 с: три истории на
 * openai/gpt-6-astra занимают ~38 с, партия не успевает записаться,
 * подложка остаётся running без batch_id.
 */
export const AUTOPILOT_AI_BUDGET_MS = 22_000;

/** Если до дедлайна меньше этого, хуки берём из шаблонов, без ещё одного AI-вызова. */
export const AUTOPILOT_HOOKS_MIN_MS = 4_000;

/**
 * Более быстрая модель для историй и хуков автопилота (ручная сборка в Студии
 * по-прежнему ходит в gpt-6-astra). Нужна, чтобы уложиться в AUTOPILOT_AI_BUDGET_MS.
 */
export const AUTOPILOT_SCENARIO_MODEL = "openai/gpt-5.4-mini" as const;

export function remainingGenerationMs(deadline: number, now = Date.now()): number {
  return Math.max(0, deadline - now);
}

/** После неудачных/долгих историй не запускаем ещё один долгий вызов за хуками. */
export function shouldSkipSlowHooks(deadline: number, now = Date.now()): boolean {
  return remainingGenerationMs(deadline, now) < AUTOPILOT_HOOKS_MIN_MS;
}

export function isAutopilotStatus(value: unknown): value is AutopilotStatus {
  return typeof value === "string" && (AUTOPILOT_STATUSES as readonly string[]).includes(value);
}

/** Подложка из библиотеки, не из воронки нового пользователя. */
export function isAutopilotSourcePath(userId: string, path: string): boolean {
  return isOwnBackingPath(userId, path) && !isFunnelSourcePath(userId, path);
}

/** Занят другой сборкой прямо сейчас (свежий running). */
export function isBlockedAutopilotStatus(status: string | null | undefined, startedAt: string | null | undefined, now = Date.now()): boolean {
  if (status !== "running") return false;
  if (!startedAt) return true;
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started)) return true;
  return now - started < AUTOPILOT_STALE_MS;
}

/** Можно ли взять этот файл в очередной круг (не свежий running). */
export function canResumeAutopilotStatus(status: string | null | undefined, startedAt: string | null | undefined, now = Date.now()): boolean {
  return !isBlockedAutopilotStatus(status, startedAt, now);
}

export type AutopilotItem = { path: string };

/**
 * Подложки, которые участвуют в круге: свои, не из воронки, не битые
 * и не занятые другой сборкой. Порядок загрузки сохраняется, уже
 * использованные остаются в круге. usedPaths оставлен для совместимости
 * и больше не исключает файл.
 */
export function eligibleAutopilotItems<T extends AutopilotItem>(args: {
  userId: string;
  items: readonly T[];
  usedPaths?: ReadonlySet<string>;
  brokenPaths?: ReadonlySet<string>;
  statusOf: (path: string) => { status: string | null; startedAt: string | null } | undefined;
  now?: number;
}): T[] {
  const now = args.now ?? Date.now();
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of args.items) {
    if (seen.has(item.path)) continue;
    if (args.brokenPaths?.has(item.path)) continue;
    if (!isAutopilotSourcePath(args.userId, item.path)) continue;
    const row = args.statusOf(item.path);
    if (row && isBlockedAutopilotStatus(row.status, row.startedAt, now)) continue;
    seen.add(item.path);
    out.push(item);
  }
  return out;
}

/**
 * Следующие need подложек по кругу после cursorPath (последняя уже взятая).
 * Если курсора нет или его больше нет в списке, начинаем с первой.
 * Когда нужно больше, чем подложек, круг повторяется (1,2,3,1,2).
 */
export function rotateAutopilotItems<T extends AutopilotItem>(args: {
  items: readonly T[];
  cursorPath?: string | null;
  need: number;
}): { take: T[]; nextCursor: string | null } {
  const ring = args.items;
  const need = Math.max(0, Math.floor(args.need));
  if (!ring.length || need < 1) return { take: [], nextCursor: args.cursorPath ?? null };
  let start = 0;
  if (args.cursorPath) {
    const idx = ring.findIndex((item) => item.path === args.cursorPath);
    start = idx >= 0 ? (idx + 1) % ring.length : 0;
  }
  const take: T[] = [];
  for (let i = 0; i < need; i++) take.push(ring[(start + i) % ring.length]!);
  return { take, nextCursor: take[take.length - 1]!.path };
}

/** Ключ хука, чтобы не поставить на ту же подложку тот же текст. */
export function hookReuseKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Для каждой подложки берём из пула хук, которого на ней ещё не было.
 * Если неиспользованных не осталось, берём следующий из пула (лучше повтор, чем пусто).
 */
export function assignUnusedHooks(args: {
  paths: readonly string[];
  pool: readonly string[];
  usedByPath: ReadonlyMap<string, ReadonlySet<string>>;
}): string[] {
  const taken = new Set<string>();
  return args.paths.map((path) => {
    const used = args.usedByPath.get(path) ?? new Set<string>();
    const pick =
      args.pool.find((hook) => {
        const key = hookReuseKey(hook);
        return key.length > 0 && !used.has(key) && !taken.has(key);
      }) ??
      args.pool.find((hook) => {
        const key = hookReuseKey(hook);
        return key.length > 0 && !used.has(key);
      }) ??
      args.pool[0] ??
      "";
    const key = hookReuseKey(pick);
    if (key) taken.add(key);
    return pick;
  });
}

/**
 * В сборке воркер пропускает битые исходники по номеру (1-based, порядок ассетов).
 * Пути без готового ролика при ненулевом skipped_sources считаем битыми.
 */
export function inferBrokenAssetPaths(args: {
  assetPaths: readonly string[];
  outputSequences: readonly number[];
  skippedCount: number;
}): string[] {
  if (args.skippedCount <= 0 || !args.assetPaths.length) return [];
  const done = new Set(args.outputSequences);
  const broken: string[] = [];
  args.assetPaths.forEach((path, index) => {
    if (!done.has(index + 1)) broken.push(path);
  });
  return broken;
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

/** Фоновая дозаправка (воркер) не тратит демо-квоту - только у кого есть активная подписка. */
export function canRefillAssemble(active: boolean): boolean {
  return active;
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
  /** Времена слотов HH:MM по Москве. Нужны, чтобы не считать уже прошедшие слоты сегодня. */
  slots?: readonly string[];
}): TomorrowBuffer {
  const now = args.now ?? new Date();
  const slotsPerDay = Math.max(0, Math.floor(args.slotsPerDay));
  const todayKey = moscowDateKey(now);
  const tomorrowKey = shiftMoscowDateKey(todayKey, 1);
  const scheduledToday = args.scheduledFor.filter((value) => scheduledOnMoscowDay(value, todayKey)).length;
  const scheduledTomorrow = args.scheduledFor.filter((value) => scheduledOnMoscowDay(value, tomorrowKey)).length;
  // Сегодня считаем только слоты, которые ещё впереди: прошедший пустой слот
  // уже не заполнить, и раньше из-за него каждый заход собирал лишний ролик.
  const nowMs = now.getTime();
  const slotTimes = args.slots ?? (slotsPerDay === DEFAULT_SLOT_TIMES.length ? DEFAULT_SLOT_TIMES : null);
  const todayDate = civilFromKey(todayKey);
  const remainingToday = slotTimes
    ? slotTimes.filter((time) => moscowSlotUtc(todayDate, time).getTime() > nowMs).length
    : slotsPerDay;
  const scheduledTodayAhead = args.scheduledFor.filter((value) => {
    if (!scheduledOnMoscowDay(value, todayKey)) return false;
    return slotTimes ? Date.parse(value as string) > nowMs : true;
  }).length;
  const todayNeed = Math.max(0, remainingToday - scheduledTodayAhead);
  const pipeline = Math.max(0, args.inPipeline ?? 0);
  const pipelineForTomorrow = Math.max(0, pipeline - todayNeed);
  const tomorrowReady = scheduledTomorrow + pipelineForTomorrow;
  const tomorrowNeed = Math.max(0, slotsPerDay - tomorrowReady);
  // То, что уже в работе или готово без слота, закроет сегодняшние слоты первым.
  const todayShort = Math.max(0, todayNeed - pipeline);
  // Потолок очереди: новые ролики встают в конец календаря, а не в дыры. Если впереди
  // уже стоит запас на оставшиеся сегодня слоты и на весь завтрашний день (где угодно,
  // хоть через неделю), больше не собираем - иначе дыра на завтра давала бы ролик на каждом заходе.
  const aheadTotal = args.scheduledFor.filter((value) => {
    const ms = value ? Date.parse(value) : NaN;
    return Number.isFinite(ms) && ms > nowMs;
  }).length;
  const cap = Math.max(0, remainingToday + slotsPerDay - aheadTotal - pipeline);
  const assemble = Math.min(todayShort + tomorrowNeed, cap);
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

/** Подсказку «загрузи подложку» показываем только когда в библиотеке ни одной. */
export function backingShortage(libraryCount: number): number {
  return Math.max(0, libraryCount) === 0 ? 1 : 0;
}

/**
 * В автопилот идут только сценарные ролики: партия `reel_style === "scenario"`
 * (не «Нарезка видео» `kind === "cuts"`).
 */
export function isAutopilotScriptedBatch(batch: {
  kind?: string | null | undefined;
  reel_style?: string | null | undefined;
}): boolean {
  return batch.kind !== "cuts" && batch.reel_style === "scenario";
}

/**
 * Готовый ролик допускается в автопилот только если он из сценарной партии
 * и имеет непустое описание (`caption`).
 */
export function isAutopilotScriptedOutput(args: {
  kind?: string | null | undefined;
  reelStyle?: string | null | undefined;
  caption?: string | null | undefined;
}): boolean {
  return (
    args.kind !== "cuts" &&
    args.reelStyle === "scenario" &&
    typeof args.caption === "string" &&
    args.caption.trim().length > 0
  );
}
