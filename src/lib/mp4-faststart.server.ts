import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Проверяет порядок верхнеуровневых MP4-атомов: возвращает true, если moov находится
 * после mdat (нет faststart, из-за чего Safari/iOS ждут догрузки конца файла перед стартом).
 */
export function needsMp4Faststart(buf: Uint8Array): boolean {
  if (buf.byteLength < 16) return false;
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // Первый атом MP4 должен быть ftyp
  const firstType = String.fromCharCode(buf[4]!, buf[5]!, buf[6]!, buf[7]!);
  if (firstType !== "ftyp") return false;

  let offset = 0;
  let seenMdat = false;
  let boxes = 0;
  while (offset + 8 <= buf.byteLength && boxes < 64) {
    boxes++;
    let size = view.getUint32(offset, false);
    const typ = String.fromCharCode(
      buf[offset + 4]!,
      buf[offset + 5]!,
      buf[offset + 6]!,
      buf[offset + 7]!,
    );
    if (size === 1) {
      if (offset + 16 > buf.byteLength) break;
      const hi = view.getUint32(offset + 8, false);
      const lo = view.getUint32(offset + 12, false);
      size = hi * 0x100000000 + lo;
    } else if (size === 0) {
      size = buf.byteLength - offset;
    }
    if (size < 8) break;

    if (typ === "moov") {
      return seenMdat;
    }
    if (typ === "mdat") {
      seenMdat = true;
    }
    offset += size;
  }
  return false;
}

function runFfmpegFaststart(inputPath: string, outputPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(
      "ffmpeg",
      ["-y", "-i", inputPath, "-c", "copy", "-movflags", "+faststart", outputPath],
      { stdio: "ignore" },
    );
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve(false);
    }, 30_000);
    child.on("error", () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
}

/**
 * Переносит moov-атом в начало MP4 без перекодирования (-c copy -movflags +faststart).
 * Если faststart уже есть или ffmpeg недоступен, возвращает исходный буфер без изменений.
 */
export async function ensureMp4Faststart(buf: Uint8Array): Promise<Uint8Array> {
  if (!needsMp4Faststart(buf)) return buf;
  const dir = await mkdtemp(join(tmpdir(), "mp4-faststart-"));
  try {
    const input = join(dir, "in.mp4");
    const output = join(dir, "out.mp4");
    await writeFile(input, buf);
    const ok = await runFfmpegFaststart(input, output);
    if (!ok) return buf;
    const out = new Uint8Array(await readFile(output));
    return out.byteLength > 0 ? out : buf;
  } catch {
    return buf;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
