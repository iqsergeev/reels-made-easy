/** Тип ролика в «Календаре»: из reel_batches.kind, без новой миграции. */

/** Порядок как во вкладках «Студии»: из галереи, охватные, экспертные, нарезка (0042). */
export const CALENDAR_REEL_KINDS = ["regular", "reach", "expert", "cuts"] as const;
export type CalendarReelKind = (typeof CALENDAR_REEL_KINDS)[number];

/**
 * reach → охватный, expert → экспертный (пока в базе нет — только легенда и маппинг),
 * cuts → клип из «Нарезки видео» (0042),
 * всё остальное, включая standard и пустое значение, — обычный.
 */
export function parseCalendarReelKind(value: string | null | undefined): CalendarReelKind {
  if (value === "reach" || value === "expert" || value === "cuts") return value;
  return "regular";
}

export function calendarReelDotClass(kind: CalendarReelKind): string {
  if (kind === "reach") return "bg-[var(--reel-reach)]";
  if (kind === "expert") return "bg-[var(--reel-expert)]";
  if (kind === "cuts") return "bg-[var(--reel-cuts)]";
  return "bg-[var(--reel-regular)]";
}

export function calendarReelChipClass(kind: CalendarReelKind): string {
  if (kind === "reach") return "bg-[var(--reel-reach)] text-[var(--reel-reach-foreground)]";
  if (kind === "expert") return "bg-[var(--reel-expert)] text-[var(--reel-expert-foreground)]";
  if (kind === "cuts") return "bg-[var(--reel-cuts)] text-[var(--reel-cuts-foreground)]";
  return "bg-[var(--reel-regular)] text-[var(--reel-regular-foreground)]";
}
