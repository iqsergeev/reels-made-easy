/**
 * Превью готового ролика (0026): JPEG первого кадра, снятый в браузере один раз.
 * Чистые правила без сети: путь в бакете, разбор data URL и проверка размера.
 */

export const POSTER_BUCKET = "reel-posters";
/** Сторона превью по длинной стороне: карточки в кабинете не шире ~200px (x2 на Retina). */
export const POSTER_MAX_SIDE = 480;
export const POSTER_QUALITY = 0.72;
/** Предел на сервере: превью 480px весит 15-60 КБ, больше - что-то не то. */
export const POSTER_MAX_BYTES = 300 * 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Путь превью: папка пользователя и id ролика. */
export function posterPath(userId: string, outputId: string): string | null {
  if (!UUID.test(userId) || !UUID.test(outputId)) return null;
  return `${userId.toLowerCase()}/${outputId.toLowerCase()}.jpg`;
}

/** data:image/jpeg;base64,... -> байты JPEG. Иначе null (не JPEG, пусто, слишком большой). */
export function parsePosterDataUrl(dataUrl: string): Uint8Array | null {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!m) return null;
  let bytes: Uint8Array;
  try {
    const bin = atob(m[1]!);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch {
    return null;
  }
  if (bytes.length < 200 || bytes.length > POSTER_MAX_BYTES) return null;
  // JPEG: FF D8 FF в начале.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  return bytes;
}

/** Размер превью под длинную сторону POSTER_MAX_SIDE, без увеличения. */
export function posterSize(width: number, height: number, max = POSTER_MAX_SIDE): { width: number; height: number } | null {
  if (!(width > 0) || !(height > 0)) return null;
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Кадр почти весь чёрный: не годится как обложка (часто так выглядит t=0 у ролика). */
export function pixelsLookBlack(data: Uint8ClampedArray, sample = 16): boolean {
  let dark = 0;
  let n = 0;
  let sum = 0;
  const step = Math.max(4, Math.floor((data.length / 4 / (sample * sample))) * 4);
  for (let i = 0; i + 2 < data.length; i += step) {
    const l = 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
    if (l < 18) dark += 1;
    sum += l;
    n += 1;
  }
  if (n <= 0) return false;
  // Почти все пиксели чёрные - или вся картинка такая тёмная, что на карточке это чёрный прямоугольник.
  return dark / n >= 0.9 || sum / n < 22;
}

/** A damaged decoded image can leave only the top strip of the picture.
 * Reject a near-uniform gray lower half only if the top actually contains image detail.
 * Testing the entire width avoids rejecting ordinary dark scenes or side bars.
 */
export function pixelsLookIncomplete(data: Uint8ClampedArray, width: number, height: number): boolean {
  if (width < 8 || height < 12 || data.length !== width * height * 4) return false;
  const lowerStart = Math.ceil(height * 0.46);
  const mid = (Math.floor(height * 0.75) * width + Math.floor(width / 2)) * 4;
  const gray = data[mid]!;
  if (gray > 150 || Math.abs(gray - data[mid + 1]!) > 4 || Math.abs(gray - data[mid + 2]!) > 4) return false;
  let flat = 0;
  let bottom = 0;
  let detailed = 0;
  let top = 0;
  const step = Math.max(1, Math.floor(Math.min(width, height) / 24));
  for (let y = 0; y < height; y += step) {
    if (y >= Math.floor(height * 0.33) && y < lowerStart) continue;
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const delta = Math.max(
        Math.abs(data[i]! - gray),
        Math.abs(data[i + 1]! - gray),
        Math.abs(data[i + 2]! - gray),
      );
      if (y >= lowerStart) {
        bottom++;
        if (delta <= 6) flat++;
      } else {
        top++;
        if (delta >= 30) detailed++;
      }
    }
  }
  return bottom > 0 && top > 0 && flat / bottom >= 0.985 && detailed / top >= 0.25;
}

/** Следующий путь обложки: первый раз uuid.jpg, замена - uuid-2.jpg, uuid-3.jpg, чтобы кэш не держал чёрный кадр. */
export function nextPosterPath(userId: string, outputId: string, existing?: string | null): string | null {
  const base = posterPath(userId, outputId);
  if (!base) return null;
  if (!existing) return base;
  const stem = `${userId.toLowerCase()}/${outputId.toLowerCase()}`;
  const lower = existing.toLowerCase();
  if (lower === `${stem}.jpg`) return `${stem}-2.jpg`;
  const m = new RegExp(`^${stem}-(\\d+)\\.jpg$`).exec(lower);
  const n = m?.[1] ? Number(m[1]) + 1 : 2;
  if (!Number.isInteger(n) || n < 2 || n > 99) return null;
  return `${stem}-${n}.jpg`;
}

/** Картинка постера почти чёрная. false, если canvas «запачкан» CORS и проверить нельзя. */
export function posterImageLooksUnusable(img: HTMLImageElement): boolean {
  if (typeof document === "undefined" || !img.naturalWidth) return false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, 16, 32);
    const { data } = ctx.getImageData(0, 0, 16, 32);
    return pixelsLookBlack(data) || pixelsLookIncomplete(data, 16, 32);
  } catch {
    return false;
  }
}

/** Итог попытки снять кадр: готовый JPEG, чёрный кадр (пробуем другой момент) или canvas закрыт (видео без CORS). */
export type PosterFrameResult = { kind: "ok"; dataUrl: string } | { kind: "black" } | { kind: "blocked" };

/** Снимает текущий кадр видео в JPEG и говорит, почему не вышло (видео с crossOrigin="anonymous"). */
export function inspectPosterFrame(video: HTMLVideoElement): PosterFrameResult {
  if (typeof document === "undefined") return { kind: "blocked" };
  const size = posterSize(video.videoWidth, video.videoHeight);
  if (!size) return { kind: "black" };
  try {
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { kind: "blocked" };
    ctx.drawImage(video, 0, 0, size.width, size.height);
    const { data } = ctx.getImageData(0, 0, size.width, size.height);
    if (pixelsLookBlack(data) || pixelsLookIncomplete(data, size.width, size.height)) return { kind: "black" };
    const url = canvas.toDataURL("image/jpeg", POSTER_QUALITY);
    return url.startsWith("data:image/jpeg") ? { kind: "ok", dataUrl: url } : { kind: "blocked" };
  } catch {
    // Видео без CORS «пачкает» canvas - тогда превью не сохраняем, карточка работает как раньше.
    return { kind: "blocked" };
  }
}

/** Снимает текущий кадр видео в JPEG (видео с crossOrigin="anonymous"). null - не вышло или кадр чёрный. */
export function capturePosterFrame(video: HTMLVideoElement): string | null {
  const res = inspectPosterFrame(video);
  return res.kind === "ok" ? res.dataUrl : null;
}

/** Путь превью подложки (0030): папка пользователя, подпапка backings и id строки user_backings. */
export function backingPosterPath(userId: string, backingId: string): string | null {
  if (!UUID.test(userId) || !UUID.test(backingId)) return null;
  return `${userId.toLowerCase()}/backings/${backingId.toLowerCase()}.jpg`;
}
