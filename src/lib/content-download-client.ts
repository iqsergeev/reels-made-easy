/**
 * Безопасное скачивание файлов «Моего контента» без навигации текущего окна.
 * На iOS PWA (standalone с экрана «Домой») переход по ссылке с Content-Disposition: attachment
 * заменяет весь интерфейс белым системным экраном предпросмотра без кнопки «Назад».
 * Поэтому файл всегда скачивается через fetch -> Blob:
 * - на iOS / во встроенном браузере: открывает нативный Share Sheet (navigator.share({ files }))
 *   с «Сохранить изображение» / «Сохранить видео» прямо поверх приложения;
 * - на компьютере / Android: создаёт Blob URL и запускает программный клик по <a download>;
 * - в iOS standalone PWA никогда не делает переход окна по ссылке даже при ошибке.
 */
import { isInAppBrowser, isIosDevice } from "./saved-video";

export type DownloadNavLike = {
  userAgent?: string;
  maxTouchPoints?: number;
  platform?: string;
  standalone?: boolean;
  canShare?: (data?: { files?: File[] }) => boolean;
  share?: (data: { files?: File[]; title?: string }) => Promise<void>;
};

export type DownloadWindowLike = {
  matchMedia?: (query: string) => { matches: boolean };
  setTimeout?: (cb: () => void, ms: number) => unknown;
};

export type DownloadContentResult =
  | { ok: true; mode: "shared" | "cancelled" | "blob" }
  | { ok: false; error: "failed" };

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  zip: "application/zip",
};

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/mp4": "m4a",
};

/** iOS Home Screen PWA (standalone-режим без панели Safari и кнопки «Назад»). */
export function isIosStandalonePwa(
  nav: DownloadNavLike = typeof navigator !== "undefined" ? (navigator as unknown as DownloadNavLike) : {},
  win: DownloadWindowLike = typeof window !== "undefined" ? (window as unknown as DownloadWindowLike) : {},
): boolean {
  if (!isIosDevice(nav)) return false;
  if (nav.standalone === true) return true;
  try {
    return Boolean(win.matchMedia?.("(display-mode: standalone)")?.matches);
  } catch {
    return false;
  }
}

/** Извлекает имя файла из заголовка Content-Disposition. */
export function parseContentDispositionFilename(header: string | null | undefined): string | null {
  if (!header) return null;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      const decoded = decodeURIComponent(star[1].trim().replace(/^["']|["']$/g, ""));
      if (decoded) return decoded;
    } catch {
      // ignore malformed encoding
    }
  }
  const plain = /filename=([^;]+)/i.exec(header);
  if (plain?.[1]) {
    const cleaned = plain[1].trim().replace(/^["']|["']$/g, "");
    if (cleaned) return cleaned;
  }
  return null;
}

/** Определяет MIME-тип файла по заголовку Content-Type или расширению имени. */
export function inferDownloadMime(filename: string, contentType?: string | null): string {
  const ct = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (ct && ct !== "application/octet-stream") return ct;
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

function ensureExtension(filename: string, mime: string): string {
  if (/.[a-z0-9]{2,5}$/i.test(filename)) return filename;
  const ext = EXT_BY_MIME[mime];
  return ext ? `${filename}.${ext}` : filename;
}

/**
 * Скачивает файл контента без навигации текущего окна.
 */
export async function downloadContentFile(
  input: { url: string; filename?: string; mimeType?: string },
  env: {
    nav?: DownloadNavLike;
    win?: DownloadWindowLike;
    doc?: Document;
    fetchFn?: typeof fetch;
    createObjectURL?: (blob: Blob) => string;
    revokeObjectURL?: (url: string) => void;
    revokeDelayMs?: number;
  } = {},
): Promise<DownloadContentResult> {
  const nav: DownloadNavLike = env.nav ?? (typeof navigator !== "undefined" ? (navigator as unknown as DownloadNavLike) : {});
  const win: DownloadWindowLike = env.win ?? (typeof window !== "undefined" ? (window as unknown as DownloadWindowLike) : {});
  const doc = env.doc ?? (typeof document !== "undefined" ? document : undefined);
  const fetchFn = env.fetchFn ?? fetch;
  const createUrl = env.createObjectURL ?? (typeof URL !== "undefined" ? URL.createObjectURL.bind(URL) : undefined);
  const revokeUrl = env.revokeObjectURL ?? (typeof URL !== "undefined" ? URL.revokeObjectURL.bind(URL) : undefined);
  const iosStandalone = isIosStandalonePwa(nav, win);
  const preferShare = isIosDevice(nav) || isInAppBrowser(nav);

  let blob: Blob;
  let resolvedName: string;
  let resolvedMime: string;
  try {
    const res = await fetchFn(input.url, { credentials: "same-origin" });
    if (!res.ok) return { ok: false, error: "failed" };
    blob = await res.blob();
    const headerName = parseContentDispositionFilename(res.headers.get("content-disposition"));
    const baseName = (input.filename?.trim() || headerName || "xreels-file").replace(/[\/\\]+/g, "-");
    resolvedMime = input.mimeType || inferDownloadMime(baseName, res.headers.get("content-type") || blob.type);
    resolvedName = ensureExtension(baseName, resolvedMime);
  } catch {
    return { ok: false, error: "failed" };
  }

  if (preferShare && typeof nav.share === "function") {
    try {
      const file = new File([blob], resolvedName, { type: resolvedMime });
      if (!nav.canShare || nav.canShare({ files: [file] })) {
        await nav.share({ files: [file] });
        return { ok: true, mode: "shared" };
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return { ok: true, mode: "cancelled" };
      }
      if (iosStandalone) {
        return { ok: false, error: "failed" };
      }
    }
  }

  // На iOS standalone PWA никогда не навигируем окно и не открываем attachment-предпросмотр.
  if (iosStandalone) {
    return { ok: false, error: "failed" };
  }

  if (!doc || !createUrl) {
    return { ok: false, error: "failed" };
  }

  const blobUrl = createUrl(blob);
  try {
    const a = doc.createElement("a");
    a.href = blobUrl;
    a.download = resolvedName;
    a.rel = "noopener";
    a.style.display = "none";
    doc.body.appendChild(a);
    a.click();
    a.remove();
  } catch {
    revokeUrl?.(blobUrl);
    return { ok: false, error: "failed" };
  }

  if (revokeUrl) {
    const delay = env.revokeDelayMs ?? 60_000;
    const schedule = win.setTimeout ?? setTimeout;
    schedule(() => revokeUrl(blobUrl), delay);
  }
  return { ok: true, mode: "blob" };
}
