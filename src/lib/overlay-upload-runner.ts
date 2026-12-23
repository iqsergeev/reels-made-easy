import type { UserOverlayItem } from "@/lib/overlays.server";
import {
  extractOverlayVideoMeta,
  resolveOverlayMime,
  validateOverlayFileBeforeUpload,
  type OverlayUploadProgress,
} from "@/lib/overlay-upload-client";

export type OverlayUploadRunnerApi = {
  uploadInit: (d: { fileName: string; size: number; mime: string }) => Promise<
    | { ok: true; overlayId: string; filePath: string; uploadUrl: string; token: string }
    | { ok: false; error: string; limitReached?: boolean }
  >;
  uploadFile: (uploadUrl: string, file: File, onProgress?: (percent: number) => void) => Promise<boolean>;
  confirm: (d: { overlayId: string; duration?: number | null; previewDataUrl?: string | null }) => Promise<
    { ok: true; overlay: UserOverlayItem } | { ok: false; error: string }
  >;
  remove: (d: { overlayId: string }) => Promise<{ ok: boolean; error?: string }>;
};

export const OVERLAY_UPLOAD_FAILED = "Не получилось загрузить файл. Проверь соединение и попробуй ещё раз.";

/**
 * Единый цикл загрузки подложек (init -> PUT с прогрессом -> confirm).
 * Используется и в «Мой контент -> Подложки», и в баннере автопилота.
 */
export async function runOverlayUploads(
  api: OverlayUploadRunnerApi,
  files: File[],
  cb: {
    onProgress: (p: OverlayUploadProgress) => void;
    onUploaded?: (overlay: UserOverlayItem) => void;
  },
): Promise<{ uploaded: UserOverlayItem[]; error: string; limitReached: boolean }> {
  const uploaded: UserOverlayItem[] = [];
  for (let idx = 0; idx < files.length; idx++) {
    const file = files[idx]!;
    const validationErr = validateOverlayFileBeforeUpload(file);
    if (validationErr) return { uploaded, error: validationErr, limitReached: false };
    const mime = resolveOverlayMime(file);
    cb.onProgress({ index: idx + 1, total: files.length, percent: 0, phase: "uploading" });
    const metaPromise = extractOverlayVideoMeta(file).catch(() => ({ duration: null, previewDataUrl: null }));
    const init = await api.uploadInit({ fileName: file.name || "video.mp4", size: file.size || 1, mime });
    if (!init.ok) return { uploaded, error: init.error, limitReached: Boolean(init.limitReached) };
    const okPut = await api.uploadFile(init.uploadUrl, file, (percent) => {
      cb.onProgress({ index: idx + 1, total: files.length, percent, phase: "uploading" });
    });
    if (!okPut) {
      await api.remove({ overlayId: init.overlayId }).catch(() => undefined);
      return { uploaded, error: OVERLAY_UPLOAD_FAILED, limitReached: false };
    }
    cb.onProgress({ index: idx + 1, total: files.length, percent: 100, phase: "saving" });
    const meta = await metaPromise;
    const payload: { overlayId: string; duration?: number | null; previewDataUrl?: string | null } = {
      overlayId: init.overlayId,
    };
    if (meta.duration !== null) payload.duration = meta.duration;
    if (meta.previewDataUrl !== null) payload.previewDataUrl = meta.previewDataUrl;
    const confirmed = await api.confirm(payload);
    if (!confirmed.ok) return { uploaded, error: confirmed.error, limitReached: false };
    uploaded.push(confirmed.overlay);
    cb.onUploaded?.(confirmed.overlay);
  }
  return { uploaded, error: "", limitReached: false };
}
