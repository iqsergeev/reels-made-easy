import { stripMp4Metadata } from "./video-metadata-strip";

/**
 * Серверная обёртка очистки метаданных видео перед сохранением и публикацией.
 * Никогда не бросает исключение: если файл не MP4 или разбор не удался, возвращает исходные байты
 * и пишет причину в лог, чтобы загрузка и публикация не ломались.
 */
export function stripVideoMetadataBytes(input: Uint8Array, context: string): Uint8Array {
  try {
    const res = stripMp4Metadata(input);
    if (res.error && res.error !== "not mp4") {
      console.warn("video metadata strip skipped", context, res.error);
    }
    return res.buf;
  } catch (e) {
    console.error("video metadata strip failed", context, e instanceof Error ? e.message : "unknown");
    return input;
  }
}

/** То же для Blob (загрузка готового MP4). При ошибке возвращает исходный Blob. */
export async function stripVideoMetadataBlob(file: Blob, context: string): Promise<Blob> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const clean = stripVideoMetadataBytes(bytes, context);
    if (clean === bytes) return file;
    return new Blob([clean as BlobPart], { type: file.type || "video/mp4" });
  } catch (e) {
    console.error("video metadata strip failed", context, e instanceof Error ? e.message : "unknown");
    return file;
  }
}
