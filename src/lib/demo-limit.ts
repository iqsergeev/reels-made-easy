/** Лимит демо: одна бесплатная партия (три ролика с водяным знаком).
 *
 *  Следующую партию можно создать только с активной подпиской. Проверка стоит
 *  в трёх местах: в интерфейсе (вместо загрузки показываем оплату), в серверной
 *  функции createReelBatch и в базе — триггер на reel_batches
 *  (drizzle/migrations/0006_demo_batch_limit.sql). Держать правила одинаковыми.
 */

/** Сколько партий даём без подписки. */
export const DEMO_BATCHES = 1;

/** Партии с этими статусами считаются израсходованным демо.
 *  Упавшая партия (failed) не считается: человек не получил ролики. */
export const COUNTED_BATCH_STATUSES = ["queued", "processing", "ready"] as const;

/** Текст ошибки, которую поднимает триггер в базе. */
export const DEMO_LIMIT_DB_ERROR = "demo_limit_reached";

export const DEMO_LIMIT_MESSAGE =
  "Демо закончилось: бесплатная партия уже собрана. Оформи подписку, чтобы собрать следующую.";

export function countsTowardDemo(status: string): boolean {
  return (COUNTED_BATCH_STATUSES as readonly string[]).includes(status);
}

/** Можно ли создать ещё одну партию. */
export function canCreateBatch({
  active,
  usedBatches,
}: {
  active: boolean;
  usedBatches: number;
}): boolean {
  return active || usedBatches < DEMO_BATCHES;
}

/** Демо израсходовано и подписки нет — показываем оплату вместо загрузки. */
export function needsPayment(args: { active: boolean; usedBatches: number }): boolean {
  return !canCreateBatch(args);
}

/** Ошибку из базы превращаем в понятный ответ. */
export function isDemoLimitError(error: { message?: string | null } | null | undefined): boolean {
  return Boolean(error?.message?.includes(DEMO_LIMIT_DB_ERROR));
}
