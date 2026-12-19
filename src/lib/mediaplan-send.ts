/**
 * «В медиаплан» из «Моего контента»: дата и время публикации по Москве.
 * Готовые картинки, карусели и видео из generated_content хранят слот в params.mediaplan_at (jsonb, без миграции).
 * Ролики (reel_batch_outputs) - в своей колонке scheduled_for.
 */
export const GENERATED_PLAN_KEY = "mediaplan_at";

const MSK = 3 * 3600_000;
const DAY = 86_400_000;

export function generatedPlannedAt(params: Record<string, unknown> | null | undefined): string | null {
  const v = params?.[GENERATED_PLAN_KEY];
  if (typeof v !== "string" || !v) return null;
  return Number.isNaN(Date.parse(v)) ? null : v;
}

/** YYYY-MM-DD по Москве. */
export function mskDateKey(ms: number): string {
  return new Date(ms + MSK).toISOString().slice(0, 10);
}

/** Дата и время слота по Москве для полей ввода. */
export function mskParts(iso: string): { date: string; time: string } {
  const s = new Date(Date.parse(iso) + MSK).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

/** ISO (UTC) из московских даты и времени. Пусто - если ввод неполный. */
export function mskIso(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const ms = Date.parse(date + "T" + time + ":00+03:00");
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** День через n суток от сегодняшнего (по Москве). */
export function mskDayOffset(nowMs: number, n: number): string {
  return mskDateKey(nowMs + n * DAY);
}

/** Дефолт: завтра 12:00 по Москве. */
export function defaultPlanSlot(nowMs: number): string {
  return mskIso(mskDayOffset(nowMs, 1), "12:00")!;
}

/** «20 дек, 18:00». */
export function formatPlanLabel(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = d.toLocaleString(locale, { day: "numeric", month: "short", timeZone: "Europe/Moscow" }).replace(/\.$/, "");
  const time = d.toLocaleString(locale, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Moscow" });
  return day + ", " + time;
}

/** Слот можно ставить только в будущее (с запасом в минуту). */
export function isFutureSlot(iso: string, nowMs: number): boolean {
  return Date.parse(iso) > nowMs + 60_000;
}
