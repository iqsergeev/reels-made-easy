import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

type Box = { x0: number; y0: number; x1: number; y1: number };

/** Ищет горизонтальные строки из похожих по размеру светлых символов. */
export function frameHasCaptionPattern(gray: Uint8Array, width: number, height: number): boolean {
  const yStart = Math.floor(height * 0.25);
  const seen = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const boxes: Box[] = [];

  for (let y = yStart; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (seen[index] || (gray[index] ?? 0) <= 215) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = index;
      seen[index] = 1;
      let x0 = x,
        x1 = x,
        y0 = y,
        y1 = y;
      while (head < tail) {
        const cur = queue[head++]!;
        const cy = Math.floor(cur / width);
        const cx = cur - cy * width;
        if (cx < x0) x0 = cx;
        if (cx > x1) x1 = cx;
        if (cy < y0) y0 = cy;
        if (cy > y1) y1 = cy;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < yStart || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= width) continue;
            const ni = ny * width + nx;
            if (!seen[ni] && (gray[ni] ?? 0) > 215) {
              seen[ni] = 1;
              queue[tail++] = ni;
            }
          }
        }
      }
      const w = x1 - x0 + 1;
      const h = y1 - y0 + 1;
      if (tail >= 5 && h >= 7 && h <= Math.max(70, height * 0.08) && w <= width * 0.18) {
        boxes.push({ x0, y0, x1, y1 });
      }
    }
  }

  boxes.sort((a, b) => a.x0 - b.x0);
  if (boxes.length > 600) boxes.length = 600;
  for (let i = 0; i < boxes.length; i++) {
    const c = boxes[i]!;
    const ch = c.y1 - c.y0 + 1;
    let last = c;
    let count = 1;
    let top = c.y0;
    let bottom = c.y1;
    for (let j = i + 1; j < boxes.length; j++) {
      const d = boxes[j]!;
      if (d.x0 > last.x1 + 100) break;
      if (d.x0 < last.x1 - 1) continue;
      const dh = d.y1 - d.y0 + 1;
      const ov = Math.min(c.y1, d.y1) - Math.max(c.y0, d.y0) + 1;
      if (ov < 0.5 * Math.min(ch, dh)) continue;
      if (d.x0 - last.x1 > Math.max(12, Math.max(ch, dh) * 1.15)) continue;
      if (Math.max(ch, dh) > Math.min(ch, dh) * 3) continue;
      last = d;
      count++;
      top = Math.min(top, d.y0);
      bottom = Math.max(bottom, d.y1);
    }
    if (count >= 6 && last.x1 - c.x0 >= (bottom - top + 1) * 2.2) return true;
  }
  return false;
}

export function ocrTsvHasCaption(tsv: string): boolean {
  const lines = new Map<string, string[]>();
  for (const row of tsv.split("\n").slice(1)) {
    const cols = row.split("\t");
    if (cols.length < 12) continue;
    const conf = Number(cols[10]);
    const word = cols.slice(11).join(" ").trim();
    const letters = word.match(/[\p{L}]/gu)?.length ?? 0;
    if (!Number.isFinite(conf) || conf < 75 || letters < 2) continue;
    const key = cols.slice(2, 5).join(":");
    const list = lines.get(key) ?? [];
    list.push(word);
    lines.set(key, list);
  }
  for (const words of lines.values()) {
    const total = words.join("").match(/[\p{L}]/gu)?.length ?? 0;
    if (words.length >= 2 && total >= 5) return true;
  }
  return false;
}

let ocrInfo: Promise<string | null> | null = null;
function getOcrLanguages(): Promise<string | null> {
  if (!ocrInfo) {
    ocrInfo = execFileAsync("tesseract", ["--list-langs"], { timeout: 5000 })
      .then(({ stdout, stderr }) => {
        const langs = (String(stdout) + "\n" + String(stderr)).split(/\s+/);
        const selected = ["rus", "eng"].filter((l) => langs.includes(l));
        return selected.length ? selected.join("+") : null;
      })
      .catch(() => null);
  }
  return ocrInfo;
}

export function montageTextSampleTimes(durationSec: number): number[] {
  const duration = Math.max(0, durationSec);
  if (duration <= 0) return [0];
  const count = duration < 3 ? 4 : duration <= 60 ? 8 : 12;
  const end = Math.max(0, duration - 0.15);
  const times = new Set<number>();
  // Первые секунды проверяем отдельно: заголовки и начальные субтитры часто стоят там.
  for (const t of [0.3, 1.2, 2.2]) {
    if (t < end) times.add(Number(t.toFixed(2)));
  }
  for (let i = 0; i < count; i++) {
    times.add(Number(((end * (i + 0.5)) / count).toFixed(2)));
  }
  if (!times.size) times.add(0);
  return [...times].sort((a, b) => a - b);
}

/** Проверяет центральную и нижнюю часть нескольких кадров исходного видео. */
export async function detectBurnedInMontageText(
  filePath: string,
  durationSec: number,
  tmpDir: string,
  prefix = "text",
): Promise<boolean> {
  const width = 576;
  const height = 1024;
  const languages = await getOcrLanguages();
  const times = montageTextSampleTimes(durationSec);
  let heuristicHits = 0;
  let ocrHits = 0;
  const deadline = Date.now() + 35_000;

  const grayPath = path.join(tmpDir, prefix + ".pgm");
  const thresholdPath = path.join(tmpDir, prefix + "-threshold.pgm");
  const cropY = Math.floor(height * 0.25);
  const cropHeight = height - cropY;
  const header = Buffer.from(`P5\n${width} ${cropHeight}\n255\n`);

  try {
    for (const t of times) {
      if (Date.now() > deadline) break;
      let gray: Buffer;
      try {
        const { stdout } = await execFileAsync(
          "ffmpeg",
          [
            "-v",
            "error",
            "-ss",
            t.toFixed(3),
            "-i",
            filePath,
            "-frames:v",
            "1",
            "-an",
            "-vf",
            `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},format=gray`,
            "-f",
            "rawvideo",
            "-pix_fmt",
            "gray",
            "pipe:1",
          ],
          { encoding: "buffer", timeout: 8000, maxBuffer: 4 * 1024 * 1024 },
        );
        gray = Buffer.from(stdout);
      } catch {
        continue;
      }
      if (gray.length < width * height) continue;

      if (frameHasCaptionPattern(gray, width, height)) heuristicHits++;
      if (heuristicHits >= 2) return true;

      if (languages && Date.now() <= deadline) {
        try {
          const crop = gray.subarray(cropY * width);
          const threshold = Buffer.alloc(crop.length);
          for (let i = 0; i < crop.length; i++) threshold[i] = (crop[i] ?? 0) > 210 ? 0 : 255;
          await fs.writeFile(grayPath, Buffer.concat([header, crop]));
          await fs.writeFile(thresholdPath, Buffer.concat([header, threshold]));

          let found = false;
          for (const image of [thresholdPath, grayPath]) {
            if (Date.now() > deadline) break;
            const { stdout } = await execFileAsync(
              "tesseract",
              [image, "stdout", "-l", languages, "--psm", "11", "tsv"],
              {
                timeout: 6000,
                maxBuffer: 2 * 1024 * 1024,
                env: { ...process.env, OMP_THREAD_LIMIT: "1" },
              },
            );
            if (ocrTsvHasCaption(String(stdout))) {
              found = true;
              break;
            }
          }
          if (found) ocrHits++;
          if (ocrHits >= 2) return true;
        } catch {
          // При ошибке распознавания остаётся проверка изображения.
        }
      }
      // Даём циклу событий обработать другие запросы между кадрами.
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    return heuristicHits + ocrHits >= 2;
  } finally {
    await Promise.all([
      fs.rm(grayPath, { force: true }).catch(() => undefined),
      fs.rm(thresholdPath, { force: true }).catch(() => undefined),
    ]);
  }
}
