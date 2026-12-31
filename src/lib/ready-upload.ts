/**
 * Единый лимит готового ролика (XR-MEDIA-016): upload_media, import_reel, ручной импорт в «Моём контенте»
 * и «+ Добавить» в медиаплане. 300 МБ - предел Reels в Instagram (300 МБ, до 15 минут), поэтому файл
 * до этого размера уходит на площадку без перекодирования. Хранилище выдерживает до 500 МБ.
 */
export const readyLimitMb = 300;
export const readyLimit = readyLimitMb * 1024 * 1024;
/** Порог, после которого кабинет всегда грузит файл напрямую в хранилище (частями, с докачкой). */
/** До этого размера включительно кабинет отправляет файл прежним путём через сервер. */
export const readyDirectMax = 20 * 1024 * 1024;
export function validPlanDate(at: string, now = Date.now()) {
  const time = Date.parse(at);
  return time >= now + 60_000 && time <= now + 90 * 86400000 && time % 60000 === 0;
}
export function readyDate(day: string, slot: string) {
  return new Date(day + "T" + slot + ":00+03:00").toISOString();
}
export function formatMb(bytes: number) {
  return (bytes / 1024 / 1024).toFixed(1).replace(".", ",");
}
export type ReadyVideoInfo = {
  sizeBytes: number;
  sizeMb: number;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  bitrateKbps: number | null;
  container: string | null;
};
