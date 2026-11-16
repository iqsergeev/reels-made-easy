/** Тип ролика в «Календаре»: из reel_batches.kind, без новой миграции. */

export const CALENDAR_REEL_KINDS = ["reach", "regular", "expert"] as const;
export type CalendarReelKind = (typeof CALENDAR_REEL_KINDS)[number];

/**
 * reach → охватный, expert → экспертный (пока в базе нет — только легенда и маппинг),
 * всё остальное, включая standard и пустое значение, — обычный.
 */
export function parseCalendarReelKind(value: string | null | undefined): CalendarReelKind {
  if (value === "reach" || value === "expert") return value;
  return "regular";
}

export function calendarReelDotClass(kind: CalendarReelKind): string {
  if (kind === "reach") return "bg-[var(--reel-reach)]";
  if (kind === "expert") return "bg-[var(--reel-expert)]";
  return "bg-[var(--reel-regular)]";
}

export function calendarReelChipClass(kind: CalendarReelKind): string {
  if (kind === "reach") return "bg-[var(--reel-reach)] text-[var(--reel-reach-foreground)]";
  if (kind === "expert") return "bg-[var(--reel-expert)] text-[var(--reel-expert-foreground)]";
  return "bg-[var(--reel-regular)] text-[var(--reel-regular-foreground)]";
}
