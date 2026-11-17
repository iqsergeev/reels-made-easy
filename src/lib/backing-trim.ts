/**
 * Подложка перед загрузкой: длиннее 10 секунд - оставляем первые 10 (src/lib/mp4-trim.ts),
 * чтобы не хранить на сервере лишнее. Обрезка без перекодирования и только если браузер
 * потом читает файл; любая неудача - грузим исходник как есть.
 */
import { BACKING_MAX_SEC, BACKING_MIN_SEC, mp4DurationSec, trimMp4 } from "./mp4-trim";
import { probeVideoDuration } from "./video-preview";

export { BACKING_MAX_SEC, BACKING_MIN_SEC };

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
    // Браузер не прочитал обрезанный файл или длительность не та - не рискуем.
    if (check !== "error" && (check === null || check <= BACKING_MAX_SEC + 2)) {
      return { file: trimmed, durationSec: cut.durationSec, trimmed: true };
    }
  }
  const duration = await mp4DurationSec(file);
  return { file, durationSec: duration, trimmed: false };
}

/** Мягкое предупреждение: короче 6 секунд ролик получится коротким, но загрузку не блокируем. */
export function isShortBacking(durationSec: number | null | undefined): boolean {
  return typeof durationSec === "number" && durationSec > 0 && durationSec < BACKING_MIN_SEC - 0.25;
}
