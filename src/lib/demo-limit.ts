/** Лимит демо: до трёх бесплатных подложек суммарно, в одной или нескольких партиях.
 *
 *  Можно начать с одного видео и позже добавить оставшиеся. Когда три подложки
 *  уже ушли в работу (queued / processing / ready), следующую можно создать
 *  только с активной подпиской. Упавшая партия не считается: человек не получил ролики.
 *
 *  Проверка стоит в трёх местах: в интерфейсе (после исчерпания лимита показываем
 *  оплату), в серверной функции createReelBatch и в базе — триггеры на reel_batches
 *  и reel_batch_assets (drizzle/migrations/0012_demo_video_limit.sql).
 *  Держать правила одинаковыми.
 */

/** Сколько подложек даём без подписки, суммарно по всем партиям. */
export const DEMO_VIDEOS = 3;

/** Партии с этими статусами считаются израсходованным демо.
 *  Упавшая партия (failed) не считается: человек не получил ролики. */
export const COUNTED_BATCH_STATUSES = ["queued", "processing", "ready"] as const;

/** Текст ошибки, которую поднимает триггер в базе. */
export const DEMO_LIMIT_DB_ERROR = "demo_limit_reached";

export const DEMO_LIMIT_MESSAGE =
  "Демо закончилось: бесплатные три подложки уже использованы. Оформи подписку, чтобы собирать дальше.";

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
