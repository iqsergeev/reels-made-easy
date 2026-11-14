/** Разбор скриншотов профиля.
 *
 *  Человек кидает один-три скриншота: шапку профиля, сетку постов, статистику.
 *  Сервис читает их и заполняет бриф сам, чтобы не заставлять заполнять поля
 *  руками и не требовать подключения Instagram ради одной ниши.
 *
 *  Разбор делает модель с картинками на стороне сервера: отправлять изображения
 *  из браузера напрямую нельзя, ключ должен остаться на сервере. Пока функции
 *  нет, здесь заглушка — как было с авторизацией и подпиской.
 */
import type { NicheId } from "./cabinet-content";
import { scanProfile } from "./profile-scan.functions";
import { cabinetDict } from "./cabinet-i18n";
import type { Lang } from "./i18n";

export type ProfileScan = {
  niche: NicheId;
  product: string;
  audience: string;
  /** Обращение к зрителю, как в профиле. */
  tone: "ty" | "vy";
  /** Две-три наблюдения о профиле: что видно по шапке и сетке. */
  notes: string[];
};

export type ScanResult = { ok: true; scan: ProfileScan } | { ok: false; message: string };

/** Подключён ли разбор. Пока нет — форма честно говорит об этом. */
export const SCAN_READY = true;

/** Сколько скриншотов принимаем за раз. */
export const MAX_SHOTS = 3;

export async function scanProfileScreenshots(
  files: File[],
  lang: Lang = "ru",
): Promise<ScanResult> {
  const bad = checkShots(files, lang);
  if (bad) return { ok: false, message: bad };
  try {
    const images = await Promise.all(files.map(toDataUrl));
    const result = await scanProfile({ data: { images, lang } });
    return result.ok
      ? result
      : { ok: false, message: cabinetDict(lang).serverError(result.message) };
  } catch {
    return { ok: false, message: cabinetDict(lang).scan.errSend };
  }
}

function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** Проверка файлов до отправки: только картинки и не больше разумного размера. */
export function checkShots(files: File[], lang: Lang = "ru"): string | null {
  const t = cabinetDict(lang).scan;
  if (files.length === 0) return t.errNone;
  if (files.length > MAX_SHOTS) return t.errTooMany(MAX_SHOTS);
  for (const f of files) {
    if (!f.type.startsWith("image/")) return t.errNotImage;
    if (f.size > 10 * 1024 * 1024) return t.errTooBig;
  }
  return null;
}
