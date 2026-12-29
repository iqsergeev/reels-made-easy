/**
 * Клиентский хелпер загрузки видео-подложек:
 * - определение MIME (включая .mov с пустым file.type),
 * - валидация размера и формата до запроса,
 * - извлечение длительности и JPEG-превью с жёстким таймаутом (никогда не висит),
 * - загрузка по signed URL через XMLHttpRequest с реальным прогрессом 0-100% и таймаутом.
 */

export const OVERLAY_UPLOAD_TIMEOUT_MS = 120_000;
export const OVERLAY_META_TIMEOUT_MS = 3_500;
export const OVERLAY_CLIENT_MAX_BYTES = 150 * 1024 * 1024;
/** Максимум подложек в одной массовой загрузке (с телефона и с компьютера). */
export const OVERLAY_BULK_MAX_FILES = 100;
const ALLOWED_MIMES = new Set(["video/mp4", "video/quicktime", "video/webm"]);
export const OVERLAY_PHOTO_MIMES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"] as const;
export const OVERLAY_PHOTO_MAX_BYTES = 30 * 1024 * 1024;
const PHOTO_EXT: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif",
};
/** Видео и фото в одной галерее подложек. */
export const OVERLAY_ACCEPT = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif";

export function isOverlayPhotoMime(mime: string | null | undefined): boolean {
  const norm = (mime ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return (OVERLAY_PHOTO_MIMES as readonly string[]).includes(norm);
}

export type OverlayUploadProgress = {
  index: number;
  total: number;
  percent: number;
  phase: "uploading" | "saving" | "syncing";
  completed?: number;
  failed?: number;
  queued?: number;
  fileName?: string;
};

export function resolveOverlayMime(file: Pick<File, "name" | "type">): string {
  const raw = (file.type || "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (ALLOWED_MIMES.has(raw) || isOverlayPhotoMime(raw)) return raw;
  if (raw === "image/jpg" || raw === "image/pjpeg") return "image/jpeg";
  if (raw === "image/heic-sequence" || raw === "image/heif-sequence") return "image/heic";
  if (raw === "video/x-m4v" || raw === "video/m4v" || raw === "video/3gpp") return "video/mp4";
  const ext = /\.([a-z0-9]{2,5})$/i.exec((file.name || "").trim())?.[1]?.toLowerCase() ?? "";
  if (ext === "mov") return "video/quicktime";
  if (ext === "webm") return "video/webm";
  if (ext === "mp4" || ext === "m4v") return "video/mp4";
  if (PHOTO_EXT[ext] && (!raw || raw === "application/octet-stream")) return PHOTO_EXT[ext]!;
  if (raw) return raw;
  return "video/mp4";
}

export function validateOverlayFileBeforeUpload(
  file: Pick<File, "name" | "size" | "type">,
  maxBytes: number = OVERLAY_CLIENT_MAX_BYTES,
): string | null {
  if (file.size > maxBytes) {
    return "Файл слишком большой (максимум 150 МБ). Сожми видео и попробуй ещё раз.";
  }
  const mime = resolveOverlayMime(file);
  if (isOverlayPhotoMime(mime)) {
    return file.size > OVERLAY_PHOTO_MAX_BYTES ? "Фото слишком большое (максимум 30 МБ)." : null;
  }
  if (!ALLOWED_MIMES.has(mime)) {
    return "Поддерживаются видео MP4, MOV, WebM и фото JPG, PNG, HEIC.";
  }
  return null;
}

export function formatOverlayUploadProgress(p: OverlayUploadProgress): string {
  const pct = Math.max(0, Math.min(100, Math.round(p.percent)));
  if (p.phase === "syncing") {
    return "Ставлю в расписание...";
  }
  if (p.phase === "saving") {
    return p.total > 1 ? `Сохраняю ${p.index} из ${p.total}...` : "Сохраняю...";
  }
  return `Загружаю ${p.index} из ${p.total} · ${pct}%`;
}

export function buildVideoPreviewSrc(videoUrl: string | null | undefined): string | null {
  if (!videoUrl) return null;
  if (videoUrl.includes("#")) return videoUrl;
  return `${videoUrl}#t=0.1`;
}

/**
 * Извлекает длительность и первый кадр видео (JPEG data URL) с жёстким таймаутом.
 * При любой ошибке или в среде без canvas/URL.createObjectURL возвращает { duration: null, previewDataUrl: null }.
 */
export async function extractOverlayVideoMeta(
  file: File,
  timeoutMs: number = OVERLAY_META_TIMEOUT_MS,
): Promise<{ duration: number | null; previewDataUrl: string | null }> {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return { duration: null, previewDataUrl: null };
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
  } catch {
    return { duration: null, previewDataUrl: null };
  }

  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    let done = false;
    let duration: number | null = null;

    const finish = (previewDataUrl: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onseeked = null;
      video.onloadeddata = null;
      video.onerror = null;
      try {
        video.removeAttribute("src");
        video.load();
      } catch {
        // ignore cleanup error
      }
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // ignore
        }
      }
      resolve({ duration, previewDataUrl });
    };

    const captureFrame = (): string | null => {
      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) return null;
        const maxW = 360;
        const scale = vw > maxW ? maxW / vw : 1;
        const w = Math.max(1, Math.round(vw * scale));
        const h = Math.max(1, Math.round(vh * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(video, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        return dataUrl.startsWith("data:image/") && dataUrl.length <= 380_000 ? dataUrl : null;
      } catch {
        return null;
      }
    };

    const timer = setTimeout(() => {
      finish(captureFrame());
    }, timeoutMs);

    video.onerror = () => finish(null);

    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration) && video.duration > 0) {
        duration = Math.round(video.duration * 100) / 100;
      }
      const target = duration && duration > 0.25 ? Math.min(0.15, duration / 4) : 0;
      try {
        if (target > 0) {
          video.currentTime = target;
        } else {
          const frame = captureFrame();
          if (frame) finish(frame);
        }
      } catch {
        finish(captureFrame());
      }
    };

    video.onseeked = () => finish(captureFrame());
    video.onloadeddata = () => {
      if (video.currentTime === 0) {
        const frame = captureFrame();
        if (frame) finish(frame);
      }
    };

    video.src = objectUrl!;
  });
}

export type UploadPutResult =
  | { ok: true }
  | { ok: false; reason: "timeout" | "network" | "http"; status?: number };

export async function uploadFileWithProgress(
  uploadUrl: string,
  file: File,
  opts?: {
    onProgress?: ((percent: number) => void) | undefined;
    timeoutMs?: number | undefined;
    contentType?: string | undefined;
  },
): Promise<UploadPutResult> {
  const timeoutMs = opts?.timeoutMs ?? OVERLAY_UPLOAD_TIMEOUT_MS;
  const contentType = opts?.contentType || resolveOverlayMime(file);

  if (typeof XMLHttpRequest !== "undefined") {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      let settled = false;
      const done = (res: UploadPutResult) => {
        if (settled) return;
        settled = true;
        resolve(res);
      };

      try {
        xhr.open("PUT", uploadUrl, true);
        xhr.timeout = timeoutMs;
        xhr.setRequestHeader("Content-Type", contentType);
        if (xhr.upload) {
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              const pct = Math.min(99, Math.max(0, Math.round((ev.loaded / ev.total) * 100)));
              opts?.onProgress?.(pct);
            }
          };
        }
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            opts?.onProgress?.(100);
            done({ ok: true });
          } else {
            done({ ok: false, reason: "http", status: xhr.status });
          }
        };
        xhr.onerror = () => done({ ok: false, reason: "network" });
        xhr.onabort = () => done({ ok: false, reason: "network" });
        xhr.ontimeout = () => done({ ok: false, reason: "timeout" });
        xhr.send(file);
      } catch {
        done({ ok: false, reason: "network" });
      }
    });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: file,
      signal: ctrl.signal,
    });
    if (res.ok) {
      opts?.onProgress?.(100);
      return { ok: true };
    }
    return { ok: false, reason: "http", status: res.status };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, reason: "timeout" };
    }
    return { ok: false, reason: "network" };
  } finally {
    clearTimeout(timer);
  }
}
