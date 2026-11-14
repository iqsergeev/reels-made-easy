/** Сколько подложек в одной партии.
 *
 *  И в демо, и по подписке — от одной до трёх: фото или видео. Больше трёх
 *  не берём, меньше одной — нечего собирать. Сервер проверяет то же самое
 *  (createReelBatch), так что лимит не обойти из браузера.
 */
import { cabinetDict } from "./cabinet-i18n";
import type { Lang } from "./i18n";

export const UPLOAD_MIN = 1;
export const UPLOAD_MAX = 3;
/** Старое имя: демо-лимит теперь тот же, что и общий. */
export const DEMO_UPLOADS = UPLOAD_MAX;

export type UploadLimits = { min: number; max: number };

export function uploadLimits(): UploadLimits {
  return { min: UPLOAD_MIN, max: UPLOAD_MAX };
}

/** Можно ли запускать: всё загружено и файлов от min до max. */
export function canStart(count: number, limits: UploadLimits = uploadLimits()): boolean {
  return count >= limits.min && count <= limits.max;
}

/** Делит выбор на принятые и лишние файлы и объясняет, почему часть не взяли. */
export function applyPickLimit<T>(
  picked: T[],
  alreadyAdded: number,
  limits: UploadLimits = uploadLimits(),
  lang: Lang = "ru",
): { accepted: T[]; skipped: number; message: string } {
  const room = Math.max(0, limits.max - alreadyAdded);
  const accepted = picked.slice(0, room);
  const skipped = picked.length - accepted.length;
  return { accepted, skipped, message: skipped > 0 ? cabinetDict(lang).upload.limitMax(limits.max) : "" };
}
