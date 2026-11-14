import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);
const pollMs = Number(process.env.POLL_INTERVAL_MS ?? 15000);
const base = (process.env.WORKER_API_URL ?? "").replace(/\/+$/, "");
const token = process.env.RENDER_WORKER_TOKEN;

if (!base || !token) {
  throw new Error("WORKER_API_URL and RENDER_WORKER_TOKEN must be configured for the render worker.");
}

let working = false;

function hookFor(sequence) {
  const hooks = [
    "Сохрани, чтобы не потерять",
    "Вот что обычно упускают",
    "Покажу на простом примере",
    "Это меняет всё",
    "Проверь себя прямо сейчас",
  ];
  return hooks[(sequence - 1) % hooks.length];
}

function srt(text) {
  return `1\n00:00:00,000 --> 00:00:04,500\n${text.replaceAll("\n", " ")}\n`;
}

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

async function claimNextBatch() {
  const data = await api("/claim");
  if (!data.batch) return null;
  return data;
}

async function processBatch({ batch, assets }) {
  if (!assets?.length) throw new Error("The queued batch has no source videos.");

  const folder = await mkdtemp(join(tmpdir(), "reels-worker-"));
  const outputs = [];
  try {
    for (let index = 0; index < assets.length; index += 1) {
      const asset = assets[index];
      const sequence = asset.sequence ?? index + 1;
      const input = join(folder, `source-${sequence}.mp4`);
      const caption = join(folder, `caption-${sequence}.srt`);
      const output = join(folder, `reel-${sequence}.mp4`);
      // The site sends the approved/generated hook per asset; older API versions did not.
      const hook = (typeof asset.hook_text === "string" && asset.hook_text.trim()) || hookFor(sequence);

      await downloadToFile(asset.download_url, input);
      await writeFile(caption, srt(hook), "utf8");

      await execute("ffmpeg", [
        "-y", "-i", input,
        "-vf", `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,subtitles=${caption}:fontsdir=/usr/share/fonts/truetype/noto`,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-movflags", "+faststart", output,
      ], { maxBuffer: 1024 * 1024 * 4 });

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
      await api("/fail", { batch_id: batch.id, error: error instanceof Error ? error.message : String(error) });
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
