/** LavaTop §5.22 duration guard, not a way to infer an interval from checkout. */
export const V2_PROVIDER_MONTH_MS = 30 * 86_400_000;

export function isConfirmedMonthlyInterval(startMs: number, endMs: number): boolean {
  return (
    Number.isSafeInteger(startMs) &&
    Number.isSafeInteger(endMs) &&
    startMs >= 0 &&
    endMs - startMs === V2_PROVIDER_MONTH_MS
  );
}
