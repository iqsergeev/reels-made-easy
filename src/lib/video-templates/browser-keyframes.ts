/**
 * Лёгкое извлечение ключевых кадров и технических метаданных референсного видео в браузере.
 * Не нагружает память web-сервера (640 MB RAM) - на сервер уходят только компактные JPEG-кадры и метаданные.
 */
export interface ExtractedReferenceMedia {
  metadata: {
    duration_sec: number;
    width: number;
    height: number;
    fps: number;
  };
  preview_data_url: string | null;
  keyframes: Array<{ time_sec: number; data_url: string }>;
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onSeeked = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("seek_failed"));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, 3000);
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = Math.max(0, timeSec);
  });
}

export async function extractReferenceKeyframesFromFile(
  file: File,
  maxFrames = 6,
): Promise<ExtractedReferenceMedia> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("metadata_timeout")), 12_000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("video_decode_error"));
      };
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
    const width = video.videoWidth || 1080;
    const height = video.videoHeight || 1920;

    const targetW = Math.min(540, width);
    const targetH = Math.max(160, Math.round((height / width) * targetW));
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");

    const count = Math.max(2, Math.min(maxFrames, Math.ceil(duration / 2.5)));
    const keyframes: Array<{ time_sec: number; data_url: string }> = [];

    if (ctx) {
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0.1 : (i + 0.15) / count;
        const t = Math.min(Math.max(0.1, duration * frac), Math.max(0.1, duration - 0.15));
        try {
          await seekVideo(video, t);
          ctx.drawImage(video, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
          if (dataUrl.startsWith("data:image/jpeg")) {
            keyframes.push({ time_sec: Number(t.toFixed(2)), data_url: dataUrl });
          }
        } catch {
          // Пропускаем проблемный кадр
        }
      }
    }

    return {
      metadata: {
        duration_sec: Number(duration.toFixed(2)),
        width,
        height,
        fps: 30,
      },
      preview_data_url: keyframes[0]?.data_url ?? null,
      keyframes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
