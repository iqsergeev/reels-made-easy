/**
 * Подложка перед загрузкой: длиннее 15 секунд режем на куски до 15 секунд
 * (src/lib/backing-split.ts), без перекодирования. Короткий ролик не трогаем.
 * Любая неудача нарезки - грузим исходник как есть, без ошибки загрузки.
 */
import { BACKING_MAX_SEC, BACKING_MIN_SEC, mp4DurationSec, trimMp4 } from "./mp4-trim";
import { splitBackingFile, type SplitBackingResult } from "./backing-split";
import { probeVideoDuration } from "./video-preview";

export { BACKING_MAX_SEC, BACKING_MIN_SEC };
export { splitBackingFile, planBackingSegments, splitProgressText, splitResultText } from "./backing-split";

export type PreparedBacking = { file: File; durationSec: number | null; trimmed: boolean };

type Probe = (file: Blob) => Promise<number | "error" | null>;

export async function prepareBackingFile(
  file: File,
  probe: Probe = probeVideoDuration,
): Promise<PreparedBacking> {
  const isVideo = file.type.startsWith("video/") || /\.(mp4|mov|m4v)$/i.test(file.name);
  if (!isVideo) return { file, durationSec: null, trimmed: false };
  const cut = await trimMp4(file, BACKING_MAX_SEC);
  if (cut) {
    const trimmed = new File([cut.blob], file.name, {
      type: file.type || "video/mp4",
      lastModified: file.lastModified,
    });
    const check = await probe(trimmed);
    if (check !== "error" && (check === null || check <= BACKING_MAX_SEC + 2)) {
      return { file: trimmed, durationSec: cut.durationSec, trimmed: true };
    }
  }
  const duration = await mp4DurationSec(file);
  return { file, durationSec: duration, trimmed: false };
}

/** Нарезка длинной подложки на куски до 15 секунд. */
export async function prepareBackingFiles(
  file: File,
  opts: { maxParts?: number; probe?: Probe } = {},
): Promise<SplitBackingResult> {
  return splitBackingFile(file, opts);
}

/** Мягкое предупреждение: короче 6 секунд ролик получится коротким, но загрузку не блокируем. */
export function isShortBacking(durationSec: number | null | undefined): boolean {
  return typeof durationSec === "number" && durationSec > 0 && durationSec < BACKING_MIN_SEC - 0.25;
}
