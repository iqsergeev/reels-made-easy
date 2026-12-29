/**
 * Фото как подложка: обычный монтаж в 6-секундное вертикальное видео с лёгким приближением.
 * Без генерации изображения.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export const PHOTO_OVERLAY_SECONDS = 6;
const FPS = 30;

function isHeic(bytes: Uint8Array, mime: string): boolean {
  if (/hei[cf]/i.test(mime)) return true;
  const brand = Buffer.from(bytes.subarray(4, 12)).toString("latin1");
  return /^ftyp(heic|heix|hevc|hevx|mif1|msf1|heim|heis)/.test(brand);
}

/** Поворот снимка из EXIF: телефонные фото часто лежат боком. */
export function jpegOrientation(bytes: Uint8Array): number {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return 1;
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const marker = b[p + 1]!;
    const len = b.readUInt16BE(p + 2);
    if (marker === 0xda || len < 2) break;
    if (marker === 0xe1 && b.toString("latin1", p + 4, p + 10) === "Exif\0\0") {
      const t = p + 10;
      if (t + 8 > b.length) return 1;
      const le = b.toString("latin1", t, t + 2) === "II";
      const u16 = (o: number) => (o + 2 <= b.length ? (le ? b.readUInt16LE(o) : b.readUInt16BE(o)) : 0);
      const u32 = (o: number) => (o + 4 <= b.length ? (le ? b.readUInt32LE(o) : b.readUInt32BE(o)) : 0);
      const ifd = t + u32(t + 4);
      const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (u16(e) === 0x0112) return u16(e + 8) || 1;
      }
      return 1;
    }
    p += 2 + len;
  }
  return 1;
}

const ROTATE: Record<number, string> = {
  2: "hflip,", 3: "hflip,vflip,", 4: "vflip,", 5: "transpose=0,", 6: "transpose=1,", 7: "transpose=3,", 8: "transpose=2,",
};

let chain: Promise<unknown> = Promise.resolve();

/** По одному фото за раз, чтобы не перегружать сервер. */
export function photoToOverlayVideo(bytes: Uint8Array, mime: string): Promise<Uint8Array> {
  const job = chain.then(() => convert(bytes, mime));
  chain = job.catch(() => undefined);
  return job;
}

async function convert(bytes: Uint8Array, mime: string): Promise<Uint8Array> {
  const dir = await mkdtemp(join(tmpdir(), "xreels-photo-"));
  try {
    let input = join(dir, "photo");
    await writeFile(input, bytes);
    if (isHeic(bytes, mime)) {
      const heic = join(dir, "photo.heic");
      await writeFile(heic, bytes);
      const jpg = join(dir, "photo.jpg");
      await run("heif-convert", ["-q", "92", heic, jpg], { timeout: 30_000 });
      const made = (await readdir(dir)).filter((f) => f.endsWith(".jpg")).sort()[0];
      if (!made) throw new Error("heic not converted");
      input = join(dir, made);
    }
    const rotate = input.endsWith(".jpg") ? "" : ROTATE[jpegOrientation(bytes)] ?? "";
    const still = join(dir, "still.png");
    // Кадрируем в 9:16 с запасом под приближение.
    await run(
      "ffmpeg",
      ["-y", "-loglevel", "error", "-noautorotate", "-i", input, "-frames:v", "1", "-vf", `${rotate}scale=1620:2880:force_original_aspect_ratio=increase,crop=1620:2880,setsar=1`, still],
      { timeout: 30_000 },
    );
    const frames = PHOTO_OVERLAY_SECONDS * FPS;
    const out = join(dir, "out.mp4");
    await run(
      "ffmpeg",
      [
        "-y", "-loglevel", "error",
        "-i", still,
        "-f", "lavfi", "-t", String(PHOTO_OVERLAY_SECONDS), "-i", "anullsrc=channel_layout=stereo:sample_rate=44100",
        "-filter_complex",
        `[0:v]zoompan=z='1+0.08*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=${FPS},format=yuv420p[v]`,
        "-map", "[v]", "-map", "1:a",
        "-t", String(PHOTO_OVERLAY_SECONDS),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-threads", "2",
        "-c:a", "aac", "-b:a", "96k",
        "-movflags", "+faststart",
        out,
      ],
      { timeout: 90_000 },
    );
    const buf = await readFile(out);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
