import { createWriteStream } from "node:fs";
import { mkdtemp, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { HOOK_POSITIONS, buildRenderArgs, buildVideoFilter, hookFor, hookLines, imageExtension, isImageSource, overlayRegions, resolveFontFile } from "./overlay.mjs";
import { analyzeRegions, stylesFromAnalysis } from "./analysis.mjs";
import { readFontMetrics } from "./font-metrics.mjs";
import { formatFailure } from "./failure.mjs";

const execute = promisify(execFile);
const pollMs = Number(process.env.POLL_INTERVAL_MS ?? 15000);
const base = (process.env.WORKER_API_URL ?? "").replace(/\/+$/, "");
const token = process.env.RENDER_WORKER_TOKEN;

if (!base || !token) {
  throw new Error("WORKER_API_URL and RENDER_WORKER_TOKEN must be configured for the render worker.");
}

let working = false;
// Позиция хука: center (по умолчанию) или top — верхняя треть над лицом.
const hookPosition = HOOK_POSITIONS.includes(process.env.REELS_HOOK_POSITION) ? process.env.REELS_HOOK_POSITION : "center";
// Автоконтраст текста по фону; REELS_AUTO_CONTRAST=0 возвращает нынешний вид.
const autoContrast = process.env.REELS_AUTO_CONTRAST !== "0";
const fontFile = await resolveFontFile();
// Границы глифов нужны для подложки хука; без них раскладка берёт типовые значения.
const fontMetrics = await readFontMetrics(fontFile).catch((error) => {
  console.error("Could not read font metrics, using defaults", error instanceof Error ? error.message : error);
  return null;
});

async function api(path, body = {}) {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Worker API ${path} failed with ${response.status}: ${text}`);
  }
  const text = await response.text();
  if (!text) return {};
  return JSON.parse(text);
}

async function downloadToFile(url, filePath) {
  const response = await fetch(url);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Download failed with ${response.status}: ${text}`);
  }
  if (!response.body) throw new Error("Download failed: response has no body.");
  await pipeline(Readable.fromWeb(response.body), createWriteStream(filePath));
}

async function readHead(filePath, bytes = 16) {
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

async function claimNextBatch() {
  const data = await api("/claim");
  if (!data.batch) return null;
  return data;
}

function watermarkFromClaim(claimed) {
  return typeof claimed.watermark_text === "string" && claimed.watermark_text.trim()
    ? claimed.watermark_text.trim()
    : "";
}

async function processBatch(claimed) {
  const { batch, assets } = claimed;
  if (!assets?.length) throw new Error("The queued batch has no source videos.");
  const watermark = watermarkFromClaim(claimed);

  const folder = await mkdtemp(join(tmpdir(), "reels-worker-"));
  const outputs = [];
  try {
    for (let index = 0; index < assets.length; index += 1) {
      const asset = assets[index];
      const sequence = asset.sequence ?? index + 1;
      let input = join(folder, `source-${sequence}`);
      const hookFile = join(folder, `hook-${sequence}.txt`);
      const output = join(folder, `reel-${sequence}.mp4`);
      // The site sends the approved/generated hook per asset; older API versions did not.
      const hook = (typeof asset.hook_text === "string" && asset.hook_text.trim()) || hookFor(sequence);

      await downloadToFile(asset.download_url, input);
      // Фото: ffmpeg читает кадр через image2, ему нужно правильное расширение.
      const head = await readHead(input);
      const image = isImageSource(asset, head);
      const extension = image ? imageExtension(head) ?? ".jpg" : ".mp4";
      await rename(input, `${input}${extension}`);
      input = `${input}${extension}`;
      const lines = hookLines(hook);
      await writeFile(hookFile, lines.join("\n"), "utf8");
      // ffmpeg 5.1 (Debian 12) не знает text_align: каждую строку рисуем отдельно по центру.
      const hookLineFiles = [];
      for (let line = 0; line < lines.length; line += 1) {
        const lineFile = join(folder, `hook-${sequence}-line-${line + 1}.txt`);
        await writeFile(lineFile, lines[line], "utf8");
        hookLineFiles.push(lineFile);
      }
      let watermarkTextFile;
      if (watermark) {
        watermarkTextFile = join(folder, `watermark-${sequence}.txt`);
        await writeFile(watermarkTextFile, watermark, "utf8");
      }

      // Яркость фона там, где будет текст; при любой ошибке — нынешний стиль.
      // У фото один кадр: длительность 0 → анализ берёт кадр с начала.
      const styles = autoContrast
        ? stylesFromAnalysis(await analyzeRegions(input, overlayRegions({
          lines, metrics: fontMetrics, position: hookPosition, watermark: Boolean(watermarkTextFile),
        }), image ? { duration: 0 } : {}))
        : {};
      if (styles.hook) {
        console.log(`Batch ${batch.id} reel ${sequence}: text style ${styles.hook.name} (box ${styles.hook.boxAlpha}, contrast ${styles.hook.contrast})`);
      }

      const filter = buildVideoFilter({
        fontFile, hookTextFile: hookFile, hookLineFiles, lines, metrics: fontMetrics, watermarkTextFile, position: hookPosition, styles,
      });
      await execute("ffmpeg", buildRenderArgs({ input, output, filter, image }), { maxBuffer: 1024 * 1024 * 4 });

      const { object_path: objectPath, upload_url: uploadUrl } = await api("/upload-url", {
        batch_id: batch.id,
        sequence,
      });
      const uploadResponse = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "video/mp4" },
        body: await readFile(output),
      });
      if (!uploadResponse.ok) {
        const text = await uploadResponse.text();
        throw new Error(`Upload failed with ${uploadResponse.status}: ${text}`);
      }
      outputs.push({ sequence, object_path: objectPath, hook_text: hook });
    }
    await api("/complete", { batch_id: batch.id, outputs });
    console.log(`Batch ${batch.id} is ready.`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** /fail с повторами: без него партия остаётся в processing и на сайте вечный «Монтаж». */
async function reportFailure(batchId, message) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await api("/fail", { batch_id: batchId, error: message });
      return;
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      console.error(`Could not report failure for batch ${batchId} (attempt ${attempt})`, text);
      // 4xx не исправится повтором.
      if (/failed with 4\d\d/.test(text) || attempt === 3) return;
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

async function tick() {
  if (working) return;
  working = true;
  let batch = null;
  try {
    const claimed = await claimNextBatch();
    if (!claimed) return;
    batch = claimed.batch;
    await processBatch(claimed);
  } catch (error) {
    if (batch) {
      console.error(`Batch ${batch.id} failed`, error);
      await reportFailure(batch.id, formatFailure(error));
    } else {
      console.error("Could not claim a batch", error);
    }
  } finally {
    working = false;
  }
}

console.log(`Reels worker started. Polling every ${pollMs} ms.`);
setInterval(() => void tick().catch((error) => console.error("Worker tick failed", error)), pollMs);
void tick().catch((error) => console.error("Worker tick failed", error));
