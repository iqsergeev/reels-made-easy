/** Media fragment so Safari and Chrome paint a frame before the user hits play.
 * 0.1, не 0: у роликов первый кадр часто чёрный (fade-in), Safari иначе оставляет чёрный прямоугольник. */
export const VIDEO_PREVIEW_TIME = 0.1;
/** Кадр для превью подложки: чуть позже старта, чтобы не снять чёрный первый кадр. */
export const BACKING_POSTER_TIME = 0.5;
/** Если кадр на 0.1 с ещё чёрный - пробуем этот момент. */
export const VIDEO_PREVIEW_RETRY_TIME = 0.5;
/** Моменты, с которых снимаем обложку: если ранний кадр чёрный (fade-in), берём следующий. */
export const VIDEO_POSTER_TIMES = [0.1, 0.5, 1, 2] as const;

/**
 * Appends `#t=0.1` to a video URL so a painted frame shows as a preview.
 * Leaves an existing fragment alone (signed URLs normally have only a query).
 */
export function videoPreviewSrc(url: string, time = VIDEO_PREVIEW_TIME): string {
  if (!url || url.includes("#")) return url;
  return `${url}#t=${time}`;
}

/** Минимальный сдвиг для Safari/macOS, чтобы декодировать и отрисовать первый кадр <video> без poster. */
export const SAFARI_FIRST_FRAME_TIME = 0.001;

/**
 * Добавляет `#t=0.001` строго после query-параметров signed URL, если нет poster и ещё нет `#`,
 * чтобы Safari/macOS гарантированно показывал первый кадр видео.
 */
export function withVideoFirstFrameFragment(url: string, poster?: string | null): string {
  if (!url || poster) return url;
  if (url.includes("#")) return url;
  return `${url}#t=${SAFARI_FIRST_FRAME_TIME}`;
}

/**
 * Первый кадр видео на клиенте, без ожидания сервера: object URL + canvas.
 * Если браузер не смог прочитать файл, возвращает null - тогда показываем само видео.
 */
export function captureVideoPoster(file: Blob, timeoutMs = 4000): Promise<string | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const snap = () => {
      try {
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (!width || !height) {
          window.clearTimeout(timer);
          finish(null);
          return;
        }
        const max = 360;
        const scale = Math.min(1, max / Math.max(width, height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          window.clearTimeout(timer);
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        window.clearTimeout(timer);
        finish(canvas.toDataURL("image/jpeg", 0.7));
      } catch {
        window.clearTimeout(timer);
        finish(null);
      }
    };
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.addEventListener("seeked", snap, { once: true });
    video.addEventListener(
      "loadeddata",
      () => {
        try {
          if (video.currentTime > 0) snap();
          else {
            const duration = Number.isFinite(video.duration) ? video.duration : BACKING_POSTER_TIME;
            video.currentTime = Math.min(Math.max(duration, 0), BACKING_POSTER_TIME);
          }
        } catch {
          snap();
        }
      },
      { once: true },
    );
    video.addEventListener(
      "error",
      () => {
        window.clearTimeout(timer);
        finish(null);
      },
      { once: true },
    );
    video.src = url;
  });
}

/** Браузер смог прочитать метаданные видео (размер кадра). Тайм-аут - считаем, что смог. */
export function probeVideoMetadata(file: File, timeoutMs = 4000): Promise<boolean> {
  if (typeof document === "undefined") return Promise.resolve(true);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(true), timeoutMs);
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.addEventListener("loadedmetadata", () => finish(video.videoWidth > 0 && video.videoHeight > 0), { once: true });
    video.addEventListener("error", () => finish(false), { once: true });
    video.src = url;
  });
}

/**
 * Длительность видео в браузере: число секунд, "error" - браузер не смог его прочитать,
 * null - не дождались ответа (или нет DOM). Нужна для проверки обрезанной подложки.
 */
export function probeVideoDuration(file: Blob, timeoutMs = 5000): Promise<number | "error" | null> {
  if (typeof document === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    let settled = false;
    const finish = (value: number | "error" | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      resolve(value);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.addEventListener(
      "loadedmetadata",
      () => finish(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null),
      { once: true },
    );
    video.addEventListener("error", () => finish("error"), { once: true });
    video.src = url;
  });
}

/** Путь файла без query/fragment: у подписанных ссылок меняется только токен (для /api/content/* сохраняем kind и id). */
export function videoFileKey(url: string | null | undefined): string {
  if (!url) return "";
  const noHash = url.split("#")[0]!;
  const qIdx = noHash.indexOf("?");
  if (qIdx === -1) return noHash;
  const base = noHash.slice(0, qIdx);
  if (base.endsWith("/api/content/poster") || base.endsWith("/api/content/download")) {
    const q = new URLSearchParams(noHash.slice(qIdx + 1));
    const kind = q.get("kind") ?? "";
    const id = q.get("id") ?? "";
    if (id) return `${base}?kind=${kind}&id=${id}`;
  }
  return base;
}

/** Та же ли это картинка/видео (тот же путь, другой токен). */
export function sameVideoFile(a: string | null | undefined, b: string | null | undefined): boolean {
  return videoFileKey(a) === videoFileKey(b);
}

/**
 * После опроса списка оставляем у тех же карточек прежние ссылки на тот же файл,
 * чтобы <video>/<img> не перезагружались (и не моргали) из-за нового токена.
 */
export function keepStableMediaUrls<T extends { id: string; url: string | null; posterUrl?: string | null | undefined }>(prev: readonly T[], next: T[]): T[] {
  const byId = new Map(prev.map((p) => [p.id, p]));
  return next.map((n) => {
    const p = byId.get(n.id);
    if (!p) return n;
    const url = p.url && n.url && sameVideoFile(p.url, n.url) ? p.url : n.url;
    const posterUrl = p.posterUrl && n.posterUrl && sameVideoFile(p.posterUrl, n.posterUrl) ? p.posterUrl : n.posterUrl;
    if (url === n.url && posterUrl === n.posterUrl) return n;
    return { ...n, url, posterUrl };
  });
}
