/** Сколько видео можно выбрать за раз.
 *
 *  Демо — ровно три подложки. После оплаты ограничений по числу партий нет,
 *  но телефон за один выбор отдаёт не больше 10 видео: мобильные браузеры
 *  тяжело переваривают десятки больших роликов разом. С компьютера можно
 *  выбрать сразу целую папку, там держим разумный потолок на одну партию.
 */
import { cabinetDict } from "./cabinet-i18n";
import type { Lang } from "./i18n";

export const DEMO_UPLOADS = 3;
export const MOBILE_PICK_LIMIT = 10;
export const DESKTOP_BATCH_LIMIT = 100;
/** Ширина, начиная с которой считаем экран компьютерным (как lg в Tailwind). */
export const DESKTOP_MIN_WIDTH = 1024;

export function isMobileViewport(width: number, userAgent = ""): boolean {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return true;
  return width < DESKTOP_MIN_WIDTH;
}

export type UploadLimits = {
  /** Сколько файлов принимаем за один выбор. */
  perPick: number;
  /** Сколько файлов может быть в партии всего. */
  perBatch: number;
  /** Ровно столько нужно для запуска (демо), иначе null. */
  exact: number | null;
};

export function uploadLimits({ demo, mobile }: { demo: boolean; mobile: boolean }): UploadLimits {
  if (demo) return { perPick: DEMO_UPLOADS, perBatch: DEMO_UPLOADS, exact: DEMO_UPLOADS };
  return {
    perPick: mobile ? MOBILE_PICK_LIMIT : DESKTOP_BATCH_LIMIT,
    perBatch: DESKTOP_BATCH_LIMIT,
    exact: null,
  };
}

/** Делит выбор на принятые и лишние файлы и объясняет, почему часть не взяли. */
export function applyPickLimit<T>(
  picked: T[],
  alreadyAdded: number,
  limits: UploadLimits,
  mobile: boolean,
  lang: Lang = "ru",
): { accepted: T[]; skipped: number; message: string } {
  const room = Math.max(0, limits.perBatch - alreadyAdded);
  const take = Math.min(picked.length, limits.perPick, room);
  const accepted = picked.slice(0, take);
  const skipped = picked.length - take;
  const t = cabinetDict(lang).upload;
  let message = "";
  if (skipped > 0) {
    if (limits.exact !== null) {
      message = t.limitDemo(limits.exact);
    } else if (take === room) {
      message = t.limitBatch(limits.perBatch);
    } else if (mobile) {
      message = t.limitMobile(MOBILE_PICK_LIMIT, take);
    } else {
      message = t.limitPick(limits.perPick, take);
    }
  }
  return { accepted, skipped, message };
}
