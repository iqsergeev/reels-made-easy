/**
 * Нормализация фото для фото-паспорта аватара:
 * телефонные снимки часто лежат в файле боком (EXIF Orientation = 6/8/3).
 * Если отправить их в модель генерации как есть, она может проигнорировать EXIF
 * и исказить лицо. Здесь мы запекаем ориентацию прямо в пиксели (orient = 1)
 * с сохранением исходных пропорций без растягивания и обрезки.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAT_ATTACH_BUCKET } from "./chat-attachment-parse";
import { jpegOrientation } from "./overlay-photo.server";

const execFileAsync = promisify(execFile);

const EXIF_ROTATE_FILTER: Record<number, string> = {
  2: "hflip,",
  3: "hflip,vflip,",
  4: "vflip,",
  5: "transpose=0,",
  6: "transpose=1,",
  7: "transpose=3,",
  8: "transpose=2,",
};

const MAX_LONG_EDGE = 2048;

export function exifRotateFilter(orientation: number): string {
  return EXIF_ROTATE_FILTER[orientation] ?? "";
}

/**
 * Приводит байты изображения к прямой ориентации (EXIF = 1) с сохранением пропорций.
 * Возвращает null, если нормализация не требуется или не удалась.
 */
export async function normalizeAvatarPhotoBytes(
  bytes: Uint8Array,
  ext: string,
): Promise<Uint8Array | null> {
  const orientation = jpegOrientation(bytes);
  const needsRotate = orientation >= 2 && orientation <= 8;
  const isLarge = bytes.byteLength > 1.5 * 1024 * 1024;
  if (!needsRotate && !isLarge) return null;

  const dir = await mkdtemp(join(tmpdir(), "xr-avatar-photo-"));
  try {
    const safeExt = /^(jpe?g|png|webp)$/i.test(ext) ? ext.toLowerCase() : "jpg";
    const src = join(dir, "in." + safeExt);
    const out = join(dir, "out.jpg");
    await writeFile(src, bytes);
    const rot = exifRotateFilter(orientation);
    const vf = `${rot}scale='min(${MAX_LONG_EDGE},iw)':'min(${MAX_LONG_EDGE},ih)':force_original_aspect_ratio=decrease,setsar=1`;
    await execFileAsync(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-noautorotate", "-i", src, "-frames:v", "1", "-vf", vf, "-q:v", "2", out],
      { timeout: 30_000 },
    );
    const buf = await readFile(out);
    return buf.byteLength > 0 ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : null;
  } catch (e) {
    console.warn("avatar photo normalize failed", e instanceof Error ? e.message : "error");
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Проверяет каждое фото аватара и при наличии EXIF-поворота или лишнего размера
 * сохраняет выпрямленную копию (EXIF = 1) с сохранением пропорций лица.
 */
export async function prepareAvatarPhotos(
  db: SupabaseClient,
  userId: string,
  photos: readonly string[],
): Promise<string[]> {
  const bucket = db.storage.from(CHAT_ATTACH_BUCKET);
  const result: string[] = [];
  for (const path of photos) {
    try {
      const { data } = await bucket.download(path);
      if (!data) {
        result.push(path);
        continue;
      }
      const bytes = new Uint8Array(await data.arrayBuffer());
      const ext = path.split(".").pop() ?? "jpg";
      const normalized = await normalizeAvatarPhotoBytes(bytes, ext);
      if (!normalized) {
        result.push(path);
        continue;
      }
      const nextPath = userId + "/avatars/photo-norm-" + crypto.randomUUID() + ".jpg";
      const up = await bucket.upload(nextPath, normalized, {
        contentType: "image/jpeg",
        upsert: false,
      });
      result.push(up.error ? path : nextPath);
    } catch {
      result.push(path);
    }
  }
  return result;
}
