/** «N мин назад» для статуса подключения. */
export function ago(iso: string, now: number, t: { justNow: string; min: string; hours: string }): string {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return t.justNow;
  if (mins < 60) return `${mins} ${t.min}`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${t.hours}`;
  return new Date(iso).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}
