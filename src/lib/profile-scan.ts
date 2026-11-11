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

export type ProfileScan = {
  niche: NicheId;
  product: string;
  audience: string;
  /** Две-три наблюдения о профиле: что видно по шапке и сетке. */
  notes: string[];
};

export type ScanResult = { ok: true; scan: ProfileScan } | { ok: false; message: string };

/** Подключён ли разбор. Пока нет — форма честно говорит об этом. */
export const SCAN_READY = true;

/** Сколько скриншотов принимаем за раз. */
export const MAX_SHOTS = 3;

export async function scanProfileScreenshots(files: File[]): Promise<ScanResult> {
  const bad = checkShots(files);
  if (bad) return { ok: false, message: bad };
  try {
    const images = await Promise.all(files.map(toDataUrl));
    return await scanProfile({ data: { images } });
  } catch {
    return { ok: false, message: "Не получилось отправить скриншоты. Попробуй ещё раз." };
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
export function checkShots(files: File[]): string | null {
  if (files.length === 0) return "Добавь хотя бы один скриншот";
  if (files.length > MAX_SHOTS) return `Больше ${MAX_SHOTS} скриншотов за раз не берём`;
  for (const f of files) {
    if (!f.type.startsWith("image/")) return "Нужны картинки: скриншот профиля или статистики";
    if (f.size > 10 * 1024 * 1024) return "Слишком большой файл, до 10 МБ";
  }
  return null;
}
