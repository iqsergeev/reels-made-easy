/** Периодическое пополнение буфера автопилота: интервал тика воркера и лимит пользователей за заход. */

/** Как часто VPS-воркер дергает /autopilot-refill. Новый секрет не нужен: тот же RENDER_WORKER_TOKEN. */
export const AUTOPILOT_REFILL_MS = 20 * 60 * 1000;

/** Сколько пользователей с включённым автопилотом обрабатываем за один тик. */
export const AUTOPILOT_REFILL_MAX_USERS = 40;

export function shouldRefillNow(lastAt: number | null | undefined, now: number, intervalMs = AUTOPILOT_REFILL_MS): boolean {
  if (lastAt == null) return true;
  return now - lastAt >= intervalMs;
}
