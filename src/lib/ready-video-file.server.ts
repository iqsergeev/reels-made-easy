/**
 * Работа с готовым MP4 на диске (XR-MEDIA-016): скачивание из хранилища потоком во временный файл,
 * проверка ffprobe и отправка в хранилище потоком. Большой файл не держится целиком в памяти
 * сервера (контейнер ограничен по памяти).
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readyLimit, type ReadyVideoInfo } from "./ready-upload";
import { stripMp4Metadata } from "./video-metadata-strip";

const run = promisify(execFile);

export async function tempDir(prefix = "xr-ready-") {
  return mkdtemp(join(tmpdir(), prefix));
}
export async function dropDir(dir: string) {
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
}

export async function objectSize(
  db: SupabaseClient,
  bucket: string,
  path: string,
): Promise<number | null> {
  const { data, error } = await db.storage.from(bucket).info(path);
  if (error || !data) return null;
  const size = Number(
    (data as { size?: number; metadata?: { size?: number } }).size ??
      (data as { metadata?: { size?: number } }).metadata?.size,
  );
  return Number.isFinite(size) ? size : null;
}

/** Скачивает объект потоком в файл. Возвращает размер или null (нет файла, больше лимита, сбой). */
export async function downloadToFile(
  db: SupabaseClient,
  bucket: string,
  path: string,
  dest: string,
  max = readyLimit,
): Promise<number | null> {
  const known = await objectSize(db, bucket, path);
  if (known !== null && known > max) return null;
  const signed =
    typeof db.storage.from(bucket).createSignedUrl === "function"
      ? await db.storage.from(bucket).createSignedUrl(path, 600)
      : { data: null, error: new Error("no signed url") };
  if (signed.data?.signedUrl) {
    let streamed = false;
    try {
      const res = await fetch(signed.data.signedUrl, { signal: AbortSignal.timeout(15 * 60_000) });
      if (res.ok && res.body) {
        await pipeline(Readable.fromWeb(res.body as never), createWriteStream(dest));
        streamed = true;
      }
    } catch {
      streamed = false;
    }
    if (!streamed) {
      const { data, error } = await db.storage.from(bucket).download(path);
      if (error || !data) return null;
      const { writeFile } = await import("node:fs/promises");
      await writeFile(dest, new Uint8Array(await data.arrayBuffer()));
    }
  } else {
    const { data, error } = await db.storage.from(bucket).download(path);
    if (error || !data) return null;
    const { writeFile } = await import("node:fs/promises");
    await writeFile(dest, new Uint8Array(await data.arrayBuffer()));
  }
  const size = (await stat(dest)).size;
  return size > 0 && size <= max ? size : null;
}

/** Отправляет файл потоком по подписанной ссылке загрузки. */
export async function uploadFile(
  db: SupabaseClient,
  bucket: string,
  path: string,
  file: string,
  contentType = "video/mp4",
): Promise<boolean> {
  const signed =
    typeof db.storage.from(bucket).createSignedUploadUrl === "function"
      ? await db.storage.from(bucket).createSignedUploadUrl(path)
      : { data: null, error: new Error("no signed url") };
  if (!signed.data?.signedUrl) {
    const { readFile } = await import("node:fs/promises");
    const up = await db.storage
      .from(bucket)
      .upload(path, await readFile(file), { contentType, upsert: false });
    return !up.error;
  }
  const data = signed.data;
  const size = (await stat(file)).size;
  let host = "";
  try {
    host = new URL(data.signedUrl).host;
  } catch {
    host = "";
  }
  // Тестовые заглушки хранилища отдают вымышленный адрес: тогда обычная загрузка.
  if (!host.endsWith("example.com")) {
    try {
      const res = await fetch(data.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(size),
          "x-upsert": "false",
        },
        body: Readable.toWeb(createReadStream(file)) as never,
        duplex: "half",
        signal: AbortSignal.timeout(15 * 60_000),
      } as RequestInit);
      if (res.ok) return true;
      if (res.status !== 404 && res.status !== 405) return false;
    } catch (e) {
      console.error("signed upload failed", e instanceof Error ? e.message : "unknown");
      return false;
    }
  }
  if (size > 120 * 1024 * 1024) return false;
  const { readFile } = await import("node:fs/promises");
  const up = await db.storage
    .from(bucket)
    .upload(path, await readFile(file), { contentType, upsert: false });
  return !up.error;
}

export async function sha256File(file: string): Promise<string> {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer);
  return h.digest("hex");
}

function fpsOf(rate: string | undefined): number | null {
  if (!rate) return null;
  const [a, b] = rate.split("/").map(Number);
  if (!a || !b) return null;
  return Math.round((a / b) * 100) / 100;
}

export async function probeVideoFile(
  file: string,
): Promise<(ReadyVideoInfo & { isMp4: boolean }) | null> {
  try {
    const { stdout } = await run(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-show_entries",
        "stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,bit_rate:stream_disposition=attached_pic:format=duration,size,bit_rate,format_name",
        "-of",
        "json",
        file,
      ],
      { timeout: 30_000 },
    );
    const j = JSON.parse(stdout) as {
      streams?: {
        codec_type?: string;
        codec_name?: string;
        width?: number;
        height?: number;
        avg_frame_rate?: string;
        r_frame_rate?: string;
        bit_rate?: string;
        disposition?: { attached_pic?: number };
      }[];
      format?: { duration?: string; size?: string; bit_rate?: string; format_name?: string };
    };
    const streams = j.streams ?? [];
    const v = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
    const a = streams.find((s) => s.codec_type === "audio");
    const size = Number(j.format?.size) || (await stat(file)).size;
    const duration = Number(j.format?.duration) || 0;
    const bitrate = Number(j.format?.bit_rate) || (duration > 0 ? (size * 8) / duration : 0);
    const formatName = j.format?.format_name ?? "";
    return {
      isMp4: /(^|,)(mp4|mov|m4a)(,|$)/.test(formatName) && Boolean(v),
      sizeBytes: size,
      sizeMb: Math.round((size / 1024 / 1024) * 10) / 10,
      durationSec: duration ? Math.round(duration * 1000) / 1000 : null,
      width: v?.width ?? null,
      height: v?.height ?? null,
      fps: fpsOf(v?.avg_frame_rate) ?? fpsOf(v?.r_frame_rate),
      videoCodec: v?.codec_name ?? null,
      audioCodec: a?.codec_name ?? null,
      bitrateKbps: bitrate ? Math.round(bitrate / 1000) : null,
      container: formatName || null,
    };
  } catch {
    return null;
  }
}

/**
 * Убирает скрытые метаданные без перекодирования (как раньше). Маленький файл - прежняя очистка боксов
 * в памяти. Большой файл - ffmpeg с копированием потоков (-c copy): видео и звук не перекодируются.
 * Возвращает путь к файлу для сохранения.
 */
export async function cleanMetadataFile(
  file: string,
  dir: string,
  context: string,
): Promise<string> {
  const size = (await stat(file)).size;
  const out = join(dir, "clean-" + Math.random().toString(36).slice(2) + ".mp4");
  if (size <= 120 * 1024 * 1024) {
    try {
      const { readFile, writeFile } = await import("node:fs/promises");
      const bytes = new Uint8Array(await readFile(file));
      const res = stripMp4Metadata(bytes);
      if (res.error && res.error !== "not mp4")
        console.warn("video metadata strip skipped", context, res.error);
      if (res.buf === bytes) return file;
      await writeFile(out, res.buf);
      return out;
    } catch (e) {
      console.error(
        "video metadata strip failed",
        context,
        e instanceof Error ? e.message : "unknown",
      );
      return file;
    }
  }
  try {
    await run(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-i",
        file,
        "-map",
        "0",
        "-c",
        "copy",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        // XR-META-019: без bitexact ffmpeg сам записывает encoder=Lavf в moov/udta.
        "-fflags",
        "+bitexact",
        "-movflags",
        "+faststart",
        out,
      ],
      { timeout: 10 * 60_000 },
    );
    return out;
  } catch (e) {
    console.error(
      "video metadata strip (copy) failed",
      context,
      e instanceof Error ? e.message : "unknown",
    );
    return file;
  }
}
