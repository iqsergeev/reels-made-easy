import type { UserOverlayItem } from "@/lib/overlays.server";
import {
  extractOverlayVideoMeta,
  isOverlayPhotoMime,
  OVERLAY_BULK_MAX_FILES,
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
  confirm: (d: {
    overlayId: string;
    duration?: number | null;
    previewDataUrl?: string | null;
    deferAutopilot?: boolean;
  }) => Promise<{ ok: true; overlay: UserOverlayItem } | { ok: false; error: string }>;
  remove: (d: { overlayId: string }) => Promise<{ ok: boolean; error?: string }>;
  finalizeBulk?: (d: { overlayIds: string[] }) => Promise<{ ok: true; synced: number; queued: number; scheduled: number }>;
};

export type FailedOverlayUpload = {
  file: File;
  error: string;
};

export type OverlayUploadBatchResult = {
  uploaded: UserOverlayItem[];
  failed: FailedOverlayUpload[];
  skipped: number;
  cancelled: boolean;
  error: string;
  limitReached: boolean;
};

export const OVERLAY_UPLOAD_FAILED = "Не получилось загрузить файл. Проверь соединение и попробуй ещё раз.";

/**
 * Устойчивая очередь загрузки подложек (1..100 файлов, с телефона и с компьютера):
 * - ограниченная параллельность (по умолчанию 3 потока, для 1 файла - 1 поток),
 * - 1 автоматический повтор при сетевом сбое PUT,
 * - ошибка одного файла не прерывает остальные (кроме демо-лимита),
 * - при массовой загрузке > 1 файла автопилот запускается один раз в конце пачки.
 */
export async function runOverlayUploads(
  api: OverlayUploadRunnerApi,
  files: File[],
  cb: {
    onProgress: (p: OverlayUploadProgress) => void;
    onUploaded?: (overlay: UserOverlayItem) => void;
    concurrency?: number;
    signal?: AbortSignal;
    maxFiles?: number;
  },
): Promise<OverlayUploadBatchResult> {
  const cap = Math.max(1, cb.maxFiles ?? OVERLAY_BULK_MAX_FILES);
  const batch = files.slice(0, cap);
  const skipped = Math.max(0, files.length - batch.length);
  const total = batch.length;
  if (total === 0) {
    return { uploaded: [], failed: [], skipped, cancelled: false, error: "", limitReached: false };
  }

  const uploaded: UserOverlayItem[] = [];
  const failed: FailedOverlayUpload[] = [];
  const perFilePercent = new Array<number>(total).fill(0);
  let completed = 0;
  let limitReached = false;
  let lastError = "";
  let nextIdx = 0;

  const isBulk = total > 1 && typeof api.finalizeBulk === "function";
  const workers = Math.min(total, Math.max(1, cb.concurrency ?? (total > 1 ? 3 : 1)));

  const emitProgress = (currentIndex: number, phase: "uploading" | "saving" | "syncing", fileName?: string) => {
    const sum = perFilePercent.reduce((acc, v) => acc + v, 0);
    const overallPct = total === 1 ? Math.round(perFilePercent[0] ?? 0) : Math.round(sum / total);
    const doneTotal = completed + failed.length;
    cb.onProgress({
      index: Math.min(total, Math.max(1, total === 1 ? currentIndex + 1 : doneTotal + (phase === "syncing" ? 0 : 1))),
      total,
      percent: phase === "saving" && total === 1 ? 100 : overallPct,
      phase,
      completed,
      failed: failed.length,
      queued: Math.max(0, total - doneTotal),
      ...(fileName ? { fileName } : {}),
    });
  };

  async function processOne(idx: number): Promise<void> {
    if (cb.signal?.aborted || limitReached) return;
    const file = batch[idx]!;
    const validationErr = validateOverlayFileBeforeUpload(file);
    if (validationErr) {
      perFilePercent[idx] = 100;
      failed.push({ file, error: validationErr });
      lastError = validationErr;
      emitProgress(idx, "uploading", file.name);
      return;
    }

    const mime = resolveOverlayMime(file);
    emitProgress(idx, "uploading", file.name);
    const metaPromise = isOverlayPhotoMime(mime)
      ? Promise.resolve({ duration: null, previewDataUrl: null })
      : extractOverlayVideoMeta(file).catch(() => ({ duration: null, previewDataUrl: null }));

    let init: Awaited<ReturnType<OverlayUploadRunnerApi["uploadInit"]>>;
    try {
      init = await api.uploadInit({ fileName: file.name || "video.mp4", size: file.size || 1, mime });
    } catch {
      perFilePercent[idx] = 100;
      failed.push({ file, error: OVERLAY_UPLOAD_FAILED });
      lastError = OVERLAY_UPLOAD_FAILED;
      emitProgress(idx, "uploading", file.name);
      return;
    }

    if (!init.ok) {
      perFilePercent[idx] = 100;
      if (init.limitReached) {
        limitReached = true;
        lastError = init.error;
        return;
      }
      failed.push({ file, error: init.error });
      lastError = init.error;
      emitProgress(idx, "uploading", file.name);
      return;
    }

    let okPut = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (cb.signal?.aborted) break;
      try {
        okPut = await api.uploadFile(init.uploadUrl, file, (percent) => {
          perFilePercent[idx] = Math.max(0, Math.min(100, percent));
          emitProgress(idx, "uploading", file.name);
        });
      } catch {
        okPut = false;
      }
      if (okPut) break;
      if (attempt === 0 && !cb.signal?.aborted) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }

    if (!okPut) {
      await api.remove({ overlayId: init.overlayId }).catch(() => undefined);
      perFilePercent[idx] = 100;
      if (!cb.signal?.aborted) {
        failed.push({ file, error: OVERLAY_UPLOAD_FAILED });
        lastError = OVERLAY_UPLOAD_FAILED;
      }
      emitProgress(idx, "uploading", file.name);
      return;
    }

    perFilePercent[idx] = 100;
    emitProgress(idx, "saving", file.name);
    const meta = await metaPromise;
    const payload: {
      overlayId: string;
      duration?: number | null;
      previewDataUrl?: string | null;
      deferAutopilot?: boolean;
    } = {
      overlayId: init.overlayId,
      ...(isBulk ? { deferAutopilot: true } : {}),
    };
    if (meta.duration !== null) payload.duration = meta.duration;
    if (meta.previewDataUrl !== null) payload.previewDataUrl = meta.previewDataUrl;

    let confirmed: Awaited<ReturnType<OverlayUploadRunnerApi["confirm"]>>;
    try {
      confirmed = await api.confirm(payload);
    } catch {
      failed.push({ file, error: OVERLAY_UPLOAD_FAILED });
      lastError = OVERLAY_UPLOAD_FAILED;
      emitProgress(idx, "uploading", file.name);
      return;
    }

    if (!confirmed.ok) {
      failed.push({ file, error: confirmed.error });
      lastError = confirmed.error;
      emitProgress(idx, "uploading", file.name);
      return;
    }

    completed += 1;
    uploaded.push(confirmed.overlay);
    cb.onUploaded?.(confirmed.overlay);
    emitProgress(idx, "uploading", file.name);
  }

  async function worker(): Promise<void> {
    while (!cb.signal?.aborted && !limitReached) {
      const idx = nextIdx;
      nextIdx += 1;
      if (idx >= total) break;
      await processOne(idx);
    }
  }

  await Promise.all(Array.from({ length: workers }, () => worker()));

  if (isBulk && uploaded.length > 0 && api.finalizeBulk) {
    emitProgress(total - 1, "syncing");
    await api.finalizeBulk({ overlayIds: uploaded.map((o) => o.id) }).catch(() => undefined);
  }

  const cancelled = Boolean(cb.signal?.aborted);
  let error = "";
  if (limitReached) {
    error = lastError;
  } else if (failed.length > 0) {
    error =
      total === 1
        ? (failed[0]?.error ?? OVERLAY_UPLOAD_FAILED)
        : `Загружено ${uploaded.length} из ${total}. Не удалось загрузить: ${failed.length}.`;
  } else if (skipped > 0) {
    error = `Взяли первые ${cap} файлов из ${files.length}. Остальные ${skipped} можно догрузить следующей пачкой.`;
  }

  return { uploaded, failed, skipped, cancelled, error, limitReached };
}
