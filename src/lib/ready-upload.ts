export const readyLimit = 64 * 1024 * 1024;
export function validPlanDate(at: string, now = Date.now()) {
  const time = Date.parse(at);
  return time >= now + 60_000 && time <= now + 90 * 86400000 && time % 60000 === 0;
}
export function readyDate(day: string, slot: string) {
  return new Date(day + "T" + slot + ":00+03:00").toISOString();
}
