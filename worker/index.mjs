import { createClient } from "@supabase/supabase-js";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execute = promisify(execFile);
const SOURCE_BUCKET = "reel-source-videos";
const OUTPUT_BUCKET = "reel-ready-videos";
const pollMs = Number(process.env.POLL_INTERVAL_MS ?? 15000);
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured for the render worker.");
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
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

async function claimNextBatch() {
  const { data: batch, error } = await supabase
    .from("reel_batches")
    .select("id,user_id")
    .eq("status", "queued")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!batch) return null;

  const { data: claimed, error: claimError } = await supabase
    .from("reel_batches")
    .update({ status: "processing" })
    .eq("id", batch.id)
    .eq("status", "queued")
    .select("id,user_id")
    .maybeSingle();
  if (claimError) throw claimError;
  return claimed;
}

async function processBatch(batch) {
  const { data: assets, error } = await supabase
    .from("reel_batch_assets")
    .select("object_path,file_name")
    .eq("batch_id", batch.id)
    .order("created_at", { ascending: true });
  if (error) throw error;
  if (!assets?.length) throw new Error("The queued batch has no source videos.");

  const folder = await mkdtemp(join(tmpdir(), "reels-worker-"));
  try {
    for (let index = 0; index < assets.length; index += 1) {
      const asset = assets[index];
      const sequence = index + 1;
      const input = join(folder, `source-${sequence}.mp4`);
      const caption = join(folder, `caption-${sequence}.srt`);
      const output = join(folder, `reel-${sequence}.mp4`);
      const hook = hookFor(sequence);

      const { data: source, error: downloadError } = await supabase.storage.from(SOURCE_BUCKET).download(asset.object_path);
      if (downloadError) throw downloadError;
      await writeFile(input, Buffer.from(await source.arrayBuffer()));
      await writeFile(caption, srt(hook), "utf8");

      await execute("ffmpeg", [
        "-y", "-i", input,
        "-vf", `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,subtitles=${caption}:fontsdir=/usr/share/fonts/truetype/noto`,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-c:a", "aac", "-movflags", "+faststart", output,
      ], { maxBuffer: 1024 * 1024 * 4 });

      const objectPath = `${batch.user_id}/${batch.id}/reel-${sequence}.mp4`;
      const { error: uploadError } = await supabase.storage.from(OUTPUT_BUCKET).upload(objectPath, await readFile(output), {
        contentType: "video/mp4", upsert: true,
      });
      if (uploadError) throw uploadError;
      const { error: outputError } = await supabase.from("reel_batch_outputs").upsert({
        batch_id: batch.id, object_path: objectPath, hook_text: hook, sequence,
      }, { onConflict: "object_path" });
      if (outputError) throw outputError;
    }
    const { error: doneError } = await supabase.from("reel_batches").update({ status: "ready" }).eq("id", batch.id);
    if (doneError) throw doneError;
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
    batch = await claimNextBatch();
    if (!batch) return;
    await processBatch(batch);
  } catch (error) {
    if (batch) {
      console.error(`Batch ${batch.id} failed`, error);
      await supabase.from("reel_batches").update({ status: "failed" }).eq("id", batch.id);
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
