// Чистые помощники для загрузки подложек: тип файла, подписи прогресса и очередь.
// Без React и сети, чтобы их можно было покрыть тестами.
import { cabinetDict } from "./cabinet-i18n";
import type { Lang } from "./i18n";

export const UPLOAD_CONCURRENCY = 2;
/** Одновременных загрузок подложек в общем блоке «Ваши подложки». */
export const BACKING_UPLOAD_CONCURRENCY = 3;
/** За один выбор или перетаскивание столько видео берём в работу. */
export const BACKING_UPLOAD_MAX = 24;

export type UploadStatus = "queued" | "uploading" | "uploaded" | "error";

export type UploadItem = {
  id: string;
  status: UploadStatus;
  size: number;
  loaded: number;
};

const EXTENSION_TYPES: Record<string, string> = {
  mov: "video/quicktime",
  qt: "video/quicktime",
  mp4: "video/mp4",
  m4v: "video/x-m4v",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
  "3gp": "video/3gpp",
  "3g2": "video/3gpp2",
  mpg: "video/mpeg",
  mpeg: "video/mpeg",
};

/** Фото, которые воркер умеет превратить в ролик (ffmpeg 5.1 без HEIC). */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const IMAGE_EXTENSIONS: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function isImageType(contentType: string | null | undefined): boolean {
  return (IMAGE_TYPES as readonly string[]).includes((contentType ?? "").toLowerCase());
}

/** Что можно указать в accept у поля выбора файла. */
export const SOURCE_ACCEPT = "video/*,.mov,.mp4,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";

/**
 * MIME-тип подложки: видео или фото (JPG, PNG, WebP). HEIC не принимаем —
 * ffmpeg воркера его не читает; iPhone при выборе из галереи сам отдаёт JPEG.
 */
export function sourceContentType(file: { name: string; type: string }): string | null {
  const video = videoContentType(file);
  if (video) return video;
  const type = file.type.trim().toLowerCase();
  if (type === "image/jpg") return "image/jpeg";
  if (isImageType(type)) return type;
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (IMAGE_EXTENSIONS[ext] && (type === "" || type === "application/octet-stream")) return IMAGE_EXTENSIONS[ext];
  return null;
}

/**
 * MIME-тип видео. Некоторые браузеры (часть Android и десктопов) отдают для .MOV
 * пустой file.type — тогда определяем тип по расширению. null, если это не видео.
 */
export function videoContentType(file: { name: string; type: string }): string | null {
  const type = file.type.trim().toLowerCase();
  if (type.startsWith("video/")) return type;
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext && EXTENSION_TYPES[ext] && (type === "" || type === "application/octet-stream")) {
    return EXTENSION_TYPES[ext];
  }
  return null;
}

export function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb > 0 && mb < 0.1 ? "0.1" : mb.toFixed(1);
}

export function uploadPercent(loaded: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.floor((loaded / total) * 100)));
}

/** «42% · 4.1 из 9.8 МБ» */
export function formatUploadProgress(loaded: number, total: number, lang: Lang = "ru"): string {
  const t = cabinetDict(lang);
  return `${uploadPercent(loaded, total)}% · ${t.upload.bytesOf(formatMegabytes(loaded), formatMegabytes(total))}`;
}

/** Какие файлы из очереди можно запустить сейчас, чтобы одновременно шло не больше limit. */
export function nextUploadsToStart<T extends Pick<UploadItem, "id" | "status">>(
  items: readonly T[],
  limit = UPLOAD_CONCURRENCY,
): string[] {
  const active = items.filter((item) => item.status === "uploading").length;
  const free = Math.max(0, limit - active);
  return items
    .filter((item) => item.status === "queued")
    .slice(0, free)
    .map((item) => item.id);
}

export function summarizeUploads(items: readonly UploadItem[]) {
  const total = items.length;
  const uploaded = items.filter((item) => item.status === "uploaded").length;
  const failed = items.filter((item) => item.status === "error").length;
  const pending = items.filter(
    (item) => item.status === "queued" || item.status === "uploading",
  ).length;
  const totalBytes = items.reduce((sum, item) => sum + item.size, 0);
  const loadedBytes = items.reduce(
    (sum, item) =>
      sum + (item.status === "uploaded" ? item.size : Math.min(item.loaded, item.size)),
    0,
  );
  return {
    total,
    uploaded,
    failed,
    pending,
    totalBytes,
    loadedBytes,
    percent: uploadPercent(loadedBytes, totalBytes),
    allUploaded: total > 0 && uploaded === total,
  };
}

/** Разделяет выбранные файлы на видео и всё остальное (фото и документы не берём). */
export function partitionVideoFiles(files: readonly File[]): { videos: File[]; rejected: File[] } {
  const videos: File[] = [];
  const rejected: File[] = [];
  for (const file of files) {
    if (videoContentType(file)) videos.push(file);
    else rejected.push(file);
  }
  return { videos, rejected };
}

/** Меньше этого размера видеофайл заведомо битый (нет даже заголовка контейнера). */
export const MIN_VIDEO_BYTES = 1024;

const ISO_BOXES = new Set(["ftyp", "moov", "mdat", "wide", "free", "skip", "pnot", "uuid"]);

/**
 * Узнаёт контейнер видео по первым байтам: MP4/MOV/3GP (ISO BMFF), WebM/MKV, AVI, MPEG.
 * true - заголовок знакомый; false - нет (файл битый или это не видео).
 */
export function looksLikeVideoHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (ISO_BOXES.has(ascii(4, 8))) return true;
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return true;
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "AVI ") return true;
  if (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && (bytes[3] === 0xba || bytes[3] === 0xb3)) return true;
  if (bytes.length > 188 && bytes[0] === 0x47 && bytes[188] === 0x47) return true; // MPEG-TS
  return false;
}

function readHead(file: Blob, n: number): Promise<Uint8Array> {
  const part = file.slice(0, n);
  if (typeof part.arrayBuffer === "function") return part.arrayBuffer().then((buf) => new Uint8Array(buf));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(part);
  });
}

/**
 * Проверка видео до загрузки, на клиенте: битый файл (например, текст с расширением .mp4)
 * не уходит на сервер и не становится подложкой. Знакомый заголовок контейнера - сразу да,
 * даже если браузер не умеет этот кодек (HEVC с iPhone в Chrome): воркер его прочитает.
 * Незнакомый заголовок - да, только если браузер сам прочитал размеры кадра (probe).
 */
export async function isReadableVideo(
  file: File,
  probe: (file: File) => Promise<boolean> = () => Promise.resolve(false),
): Promise<boolean> {
  if (file.size < MIN_VIDEO_BYTES) return false;
  try {
    if (looksLikeVideoHeader(await readHead(file, 192))) return true;
  } catch {
    return true; // не смогли прочитать начало - не мешаем, решит сервер
  }
  try {
    return await probe(file);
  } catch {
    return false;
  }
}
