/** Лимит бесплатного тарифа: до пяти подложек суммарно, на каждую - один заголовок ИЛИ один сценарный ролик.
 *  Подложки можно загружать в одной или нескольких партиях.
 *
 *  Можно начать с одного видео и позже добавить оставшиеся. Когда пять подложек
 *  уже ушли в работу (queued / processing / ready), следующую можно создать
 *  только с активной подпиской. Упавшая партия не считается: человек не получил ролики.
 *
 *  Проверка стоит в трёх местах: в интерфейсе (после исчерпания лимита показываем
 *  оплату), в серверной функции createReelBatch и в базе — триггеры на reel_batches
 *  и reel_batch_assets (drizzle/migrations/0012_demo_video_limit.sql).
 *  Держать правила одинаковыми.
 */

/** Сколько подложек даём без подписки, суммарно по всем партиям. */
export const DEMO_VIDEOS = 5;

/** На одну подложку бесплатно: один хук-заголовок ИЛИ один сценарный ролик (подложка = один ролик). */
export const FREE_HOOKS_PER_BACKING = 1;

/** Экспресс-распаковка в бесплатном тарифе: максимум столько вопросов. */
export const FREE_EXPRESS_QUESTIONS = 5;

/** Все числа бесплатного тарифа в одном месте: сервер, интерфейс и соседние разделы берут их отсюда. */
export const FREE_LIMITS = {
  backings: DEMO_VIDEOS,
  hooksPerBacking: FREE_HOOKS_PER_BACKING,
  expressQuestions: FREE_EXPRESS_QUESTIONS,
} as const;

/** Партии с этими статусами считаются израсходованным демо.
 *  Упавшая партия (failed) не считается: человек не получил ролики. */
export const COUNTED_BATCH_STATUSES = ["queued", "processing", "ready"] as const;

/** Текст ошибки, которую поднимает триггер в базе. */
export const DEMO_LIMIT_DB_ERROR = "demo_limit_reached";

export const DEMO_LIMIT_MESSAGE =
  "Демо закончилось: бесплатные пять подложек уже использованы. Оформи подписку, чтобы собирать дальше.";

/** Вторая сборка на ту же подложку (второй заголовок или сценарий) - только по подписке. */
export const DEMO_HOOK_LIMIT_MESSAGE =
  "В бесплатном тарифе на одну подложку - один заголовок или один сценарный ролик. Ещё один на ту же подложку - по подписке.";

/** Шестой вопрос экспресс-распаковки - только по подписке. */
export const FREE_EXPRESS_LIMIT_MESSAGE =
  "В бесплатном тарифе экспресс-распаковка - до пяти вопросов. Остальные вопросы - по подписке.";

export function countsTowardDemo(status: string): boolean {
  return (COUNTED_BATCH_STATUSES as readonly string[]).includes(status);
}

/** Сколько подложек ещё можно отправить в демо. */
export function remainingDemoVideos(usedVideos: number): number {
  return Math.max(0, DEMO_VIDEOS - Math.max(0, usedVideos));
}

/** Сумма source_count по партиям, которые считаются в демо. */
export function usedVideosFromBatches(
  rows: { source_count?: number | null; sourceCount?: number | null; status?: string; kind?: string | null }[] | null | undefined,
): number {
  return (rows ?? []).reduce((sum, row) => {
    if (row.status !== undefined && !countsTowardDemo(row.status)) return sum;
    // Партия «Нарезки видео» (0042) - служебная, подложек в ней нет.
    if (row.kind === "cuts") return sum;
    return sum + (row.source_count ?? row.sourceCount ?? 0);
  }, 0);
}

/** Можно ли создать ещё одну демо-партию: осталось место хотя бы на одну подложку. */
export function canCreateBatch({
  active,
  usedVideos,
}: {
  active: boolean;
  usedVideos: number;
}): boolean {
  return active || remainingDemoVideos(usedVideos) > 0;
}

/** Влезает ли этот набор подложек в оставшийся демо-лимит. */
export function canAcceptDemoAssets({
  usedVideos,
  incoming,
}: {
  usedVideos: number;
  incoming: number;
}): boolean {
  return incoming >= 1 && usedVideos + incoming <= DEMO_VIDEOS;
}

/** Сообщение, если в партии больше подложек, чем осталось в демо. */
export function demoAssetsOverflowMessage(remaining: number): string {
  const word = remaining === 1 ? "подложку" : "подложки";
  return `В демо можно загрузить ещё ${remaining} ${word}.`;
}

/** Демо израсходовано и подписки нет — показываем оплату вместо загрузки. */
export function needsPayment(args: { active: boolean; usedVideos: number }): boolean {
  return !canCreateBatch(args);
}

/** Ошибку из базы превращаем в понятный ответ. */
export function isDemoLimitError(error: { message?: string | null } | null | undefined): boolean {
  return Boolean(error?.message?.includes(DEMO_LIMIT_DB_ERROR));
}

/** Разбирает demoAssetsOverflowMessage — для перевода на английский. */
export function parseDemoOverflowMessage(message: string): number | null {
  const match = /^В демо можно загрузить ещё (\d+) подложк[уи]\.$/.exec(message);
  return match ? Number(match[1]) : null;
}

export type FreeCheck =
  | { ok: true }
  | { ok: false; paymentRequired: true; code: "backings" | "hooks" | "express"; error: string };

/** Подложки из этого набора, на которые уже была сборка (или которые повторяются внутри набора). */
export function reusedBackingPaths(usedPaths: Iterable<string>, incoming: readonly string[]): string[] {
  const used = new Set(usedPaths);
  const seen = new Set<string>();
  const reused: string[] = [];
  for (const path of incoming) {
    if (used.has(path) || seen.has(path)) reused.push(path);
    seen.add(path);
  }
  return reused;
}

/**
 * Общая проверка бесплатного тарифа для сборки (чат, «Цех», автопилот): активная подписка - без ограничений.
 * Иначе не больше FREE_LIMITS.backings подложек суммарно и по одному заголовку или сценарию на подложку.
 */
export function checkFreeBatch(args: {
  active: boolean;
  usedVideos: number;
  usedPaths: Iterable<string>;
  incomingPaths: readonly string[];
}): FreeCheck {
  if (args.active) return { ok: true };
  if (!canCreateBatch({ active: false, usedVideos: args.usedVideos })) {
    return { ok: false, paymentRequired: true, code: "backings", error: DEMO_LIMIT_MESSAGE };
  }
  if (reusedBackingPaths(args.usedPaths, args.incomingPaths).length > 0) {
    return { ok: false, paymentRequired: true, code: "hooks", error: DEMO_HOOK_LIMIT_MESSAGE };
  }
  return { ok: true };
}

/** Экспресс-распаковка: можно ли задать ещё вопрос (answered - сколько уже отвечено). */
export function checkFreeExpressQuestion(args: { active: boolean; answered: number }): FreeCheck {
  if (args.active || args.answered < FREE_EXPRESS_QUESTIONS) return { ok: true };
  return { ok: false, paymentRequired: true, code: "express", error: FREE_EXPRESS_LIMIT_MESSAGE };
}
