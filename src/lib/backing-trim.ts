/**
 * Подложка сохраняется целиком, с исходной длительностью.
 * Короткие ролики в готовых публикациях могут повторяться при сборке.
 */
import { BACKING_MAX_SEC, BACKING_MIN_SEC, mp4DurationSec } from "./mp4-trim";
import type { SplitBackingResult } from "./backing-split";
import { probeVideoDuration } from "./video-preview";

export { BACKING_MAX_SEC, BACKING_MIN_SEC };
export { planBackingSegments, splitProgressText, splitResultText } from "./backing-split";

export type PreparedBacking = { file: File; durationSec: number | null; trimmed: boolean };

type Probe = (file: Blob) => Promise<number | "error" | null>;

export async function prepareBackingFile(
  file: File,
  probe: Probe = probeVideoDuration,
): Promise<PreparedBacking> {
  const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|m4v)$/i.test(file.name);
  if (!isVideo) return { file, durationSec: null, trimmed: false };
  let duration = await mp4DurationSec(file);
  if (duration == null) {
    try {
      const probed = await probe(file);
      if (typeof probed === "number" && Number.isFinite(probed) && probed > 0) duration = probed;
    } catch {
      duration = null;
    }
  }
  return { file, durationSec: duration, trimmed: false };
}

/** Сохранить исходное видео одной подложкой без нарезки. */
export async function keepFullBackingFile(
  file: File,
  opts: { maxParts?: number; probe?: Probe } = {},
): Promise<SplitBackingResult> {
  // Полный файл не нужно дополнительно проигрывать ради определения длительности.
  const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|m4v)$/i.test(file.name);
  const duration = !isVideo ? null : opts.probe ? (await prepareBackingFile(file, opts.probe)).durationSec : await mp4DurationSec(file);
  const prepared = { file, durationSec: duration, trimmed: false };
  if (opts.maxParts != null && Math.floor(opts.maxParts) <= 0) {
    return { files: [], split: false, originalSec: prepared.durationSec, planned: 1, kept: 0, skipped: 1 };
  }
  return { files: [file], split: false, originalSec: prepared.durationSec, planned: 1, kept: 1, skipped: 0 };
}

export const splitBackingFile = keepFullBackingFile;
export const prepareBackingFiles = keepFullBackingFile;

/** Мягкое предупреждение: короче 6 секунд ролик получится коротким, но загрузку не блокируем. */
export function isShortBacking(durationSec: number | null | undefined): boolean {
  return typeof durationSec === "number" && durationSec > 0 && durationSec < BACKING_MIN_SEC - 0.25;
}
