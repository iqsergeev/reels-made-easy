const DAY_MS = 86_400_000;

/**
 * МАКЕТ: правило продления - +30 дней к текущей дате окончания тарифа.
 * Если тариф уже закончился (или даты нет) - 30 дней от текущего момента:
 * max(subscription_expires_at, now()) + 30 дней. Только для показа.
 */
export function renewedUntil(
  expiresAt: string | null | undefined,
  now: Date | number = Date.now(),
): string {
  const nowMs = typeof now === "number" ? now : now.getTime();
  const expMs = expiresAt ? Date.parse(expiresAt) : NaN;
  const base = Number.isFinite(expMs) ? Math.max(expMs, nowMs) : nowMs;
  return new Date(base + 30 * DAY_MS).toISOString();
}
