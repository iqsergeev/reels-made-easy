/**
 * Безопасное скачивание файлов «Моего контента» без навигации текущего окна.
 * На iOS PWA (standalone с экрана «Домой») переход по ссылке с Content-Disposition: attachment
 * заменяет весь интерфейс белым системным экраном предпросмотра без кнопки «Назад».
 * Поэтому файл всегда скачивается через fetch -> Blob:
 * - на iOS / во встроенном браузере: открывает нативный Share Sheet (navigator.share({ files }))
 *   с «Сохранить изображение» / «Сохранить видео» прямо поверх приложения;
 * - на компьютере / Android: создаёт Blob URL и запускает программный клик по <a download>;
 * - в iOS standalone PWA никогда не делает переход окна по ссылке даже при ошибке;
 * - если на iOS системное «Поделиться» недоступно после долгой загрузки (NotAllowedError - истекла
 *   user activation), показывает плашку «Сохранить»: нажатие открывает «Поделиться» с готовым файлом.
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
  | { ok: true; mode: "shared" | "cancelled" | "blob" | "prompt" }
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

function errorName(err: unknown): string {
  return err && typeof err === "object" && "name" in err ? String((err as { name?: unknown }).name ?? "") : "";
}

/**
 * iOS снимает transient user activation примерно через 5 секунд после нажатия.
 * Если файл (особенно большое видео) качался дольше, navigator.share() падает с NotAllowedError,
 * поэтому для готового файла показываем кнопку «Сохранить» - новое нажатие снова даёт активацию.
 */
function isUserActivationActive(nav: DownloadNavLike): boolean {
  try {
    const ua = (nav as { userActivation?: { isActive?: boolean } }).userActivation;
    if (ua && typeof ua.isActive === "boolean") return ua.isActive;
  } catch {
    // ignore
  }
  return true;
}

export const DOWNLOAD_SAVE_PROMPT_ID = "xreels-download-save-prompt";

/**
 * Монохромная плашка «Файл готов - Сохранить» поверх приложения.
 * Нажатие «Сохранить» вызывает navigator.share({ files }) синхронно в обработчике клика.
 * Никогда не навигирует окно (безопасно для iOS standalone PWA).
 */
export function showSavePrompt(
  file: File,
  nav: DownloadNavLike,
  doc: Document,
  opts: { video?: boolean } = {},
): boolean {
  if (typeof nav.share !== "function" || !doc.body) return false;
  doc.getElementById(DOWNLOAD_SAVE_PROMPT_ID)?.remove();
  const isVideo = opts.video ?? file.type.startsWith("video/");

  const wrap = doc.createElement("div");
  wrap.id = DOWNLOAD_SAVE_PROMPT_ID;
  wrap.setAttribute("role", "dialog");
  wrap.setAttribute("aria-live", "polite");
  wrap.setAttribute("data-testid", "download-save-prompt");
  wrap.style.cssText = [
    "position:fixed",
    "left:12px",
    "right:12px",
    "bottom:calc(16px + env(safe-area-inset-bottom, 0px))",
    "z-index:2147483000",
    "display:flex",
    "align-items:center",
    "gap:10px",
    "padding:12px 12px 12px 16px",
    "border-radius:16px",
    "border:1px solid rgba(255,255,255,0.16)",
    "background:#141414",
    "color:#ffffff",
    "box-shadow:0 12px 32px rgba(0,0,0,0.55)",
    "font:500 14px/1.3 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif",
    "max-width:440px",
    "margin:0 auto",
  ].join(";");

  const text = doc.createElement("span");
  text.style.cssText = "flex:1;min-width:0;color:#ffffff";
  text.textContent = isVideo ? "Видео готово - нажми «Сохранить»" : "Файл готов - нажми «Сохранить»";

  const save = doc.createElement("button");
  save.type = "button";
  save.setAttribute("data-testid", "download-save-prompt-save");
  save.textContent = "Сохранить";
  save.style.cssText =
    "flex-shrink:0;height:36px;padding:0 14px;border-radius:12px;border:0;background:#ffffff;color:#000000;font:600 13px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;cursor:pointer";

  const close = doc.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "Закрыть");
  close.setAttribute("data-testid", "download-save-prompt-close");
  close.textContent = "×";
  close.style.cssText =
    "flex-shrink:0;width:32px;height:32px;border-radius:999px;border:1px solid rgba(255,255,255,0.16);background:transparent;color:rgba(255,255,255,0.8);font:400 20px/1 -apple-system,BlinkMacSystemFont,sans-serif;cursor:pointer";

  let timer: ReturnType<typeof setTimeout> | undefined;
  const remove = () => {
    if (timer) clearTimeout(timer);
    wrap.remove();
  };
  save.addEventListener("click", () => {
    // Вызов синхронно внутри клика - user activation активна.
    let p: Promise<void> | undefined;
    try {
      p = nav.share!({ files: [file] });
    } catch {
      p = undefined;
    }
    remove();
    if (p && typeof p.catch === "function") p.catch(() => {});
  });
  close.addEventListener("click", remove);
  timer = setTimeout(remove, 120_000);

  wrap.appendChild(text);
  wrap.appendChild(save);
  wrap.appendChild(close);
  doc.body.appendChild(wrap);
  return true;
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
    const file = new File([blob], resolvedName, { type: resolvedMime });
    let shareable = true;
    try {
      shareable = !nav.canShare || nav.canShare({ files: [file] });
    } catch {
      shareable = false;
    }
    if (shareable) {
      // Активация уже истекла (долгая загрузка большого видео) - сразу предлагаем повторное нажатие.
      if (!isUserActivationActive(nav) && doc && showSavePrompt(file, nav, doc)) {
        return { ok: true, mode: "prompt" };
      }
      try {
        await nav.share({ files: [file] });
        return { ok: true, mode: "shared" };
      } catch (err) {
        const name = errorName(err);
        if (name === "AbortError") {
          return { ok: true, mode: "cancelled" };
        }
        // NotAllowedError: «The request is not allowed by the user agent...» - потеряна user activation.
        if (doc && showSavePrompt(file, nav, doc)) {
          return { ok: true, mode: "prompt" };
        }
        if (iosStandalone) {
          return { ok: false, error: "failed" };
        }
      }
    } else if (iosStandalone) {
      if (doc && showSavePrompt(file, nav, doc)) {
        return { ok: true, mode: "prompt" };
      }
      return { ok: false, error: "failed" };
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
