/** Число пропущенных битых видео из reel_batches.skipped_sources (0022): всё, что не целое число от 0, - это 0. */
export function parseSkippedSources(value: unknown): number {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? Math.min(n, 500) : 0;
}
