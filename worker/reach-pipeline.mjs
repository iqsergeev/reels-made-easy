/**
 * Локальный и воркерный конвейер: разбор исходника и сборка охватного ролика.
 * Instagram-исходники допустимы только в локальном тесте, в продуктовую базу не пишутся.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cutFrame, parseProbe, parseSceneTimestamps, probeArgs, sceneDetectArgs } from "./cut-detect.mjs";
import { layersForSegment, normalizeInsertSegment, pickInsertSegment } from "./reach-segment.mjs";
import { recognizeReachHook } from "./reach-vision.mjs";
import {
  buildExtractAudioArgs,
  buildExtractHeadArgs,
  buildExtractTailArgs,
  buildPreviewFrameArgs,
  buildReachRenderArgs,
  hookLayersOnly,
  pickBackingAsset,
} from "./reach-render.mjs";
import { resolveFontFile } from "./overlay.mjs";

const execute = promisify(execFile);

export async function runFfprobe(input, { ffprobe = "ffprobe", timeout = 60_000 } = {}) {
  const { stdout } = await execute(ffprobe, probeArgs(input), { timeout, maxBuffer: 2 * 1024 * 1024 });
  return parseProbe(stdout);
}

async function sceneLog(input, { ffmpeg = "ffmpeg", timeout = 120_000 } = {}) {
  return await new Promise((resolve, reject) => {
    execFile(ffmpeg, sceneDetectArgs(input), { timeout, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      const log = `${stderr ?? ""}\n${stdout ?? ""}`;
      if (error && !/pts_time:/.test(log) && !stderr) reject(error);
      else resolve(log);
    });
  });
}

/**
 * Разбор исходника: стыки, слои текста, тип хука и заменяемый кусок
 * (начало или середина). cut_point_sec / cut_frame — где начинается хвост
 * исходника (конец заменяемого куска), как и раньше.
 * allowMiddle=false — сайт ещё не выдал upload для head, тогда только начало.
 */
export async function analyzeReachSource(input, {
  workdir,
  ffmpeg = "ffmpeg",
  ffprobe = "ffprobe",
  manualLayers,
  manualHookType,
  manualSegment,
  allowMiddle = true,
  env = process.env,
} = {}) {
  const probe = await runFfprobe(input, { ffprobe });
  const log = await sceneLog(input, { ffmpeg });
  const scenes = parseSceneTimestamps(log);
  const vision = await recognizeReachHook({ manualLayers, manualHookType, env });
  const segment = pickInsertSegment({
    scenes,
    duration: probe.duration,
    layers: vision.layers,
    hookType: vision.hook_type,
    personStartSec: vision.person_start_sec,
    manual: manualSegment,
    allowMiddle,
  });
  const middle = segment.position === "middle";
  const frame = cutFrame(segment.end_sec, probe.fps);
  const tailStartSec = middle ? segment.end_sec : frame / probe.fps;
  const hookDuration = middle ? segment.end_sec - segment.start_sec : tailStartSec;
  await mkdir(workdir, { recursive: true });
  const head = middle ? join(workdir, "head.mp4") : null;
  const tail = join(workdir, "tail.mp4");
  const audio = join(workdir, "audio.m4a");
  const preview = join(workdir, "preview.png");
  if (head) {
    await execute(ffmpeg, buildExtractHeadArgs({ input, output: head, endSec: segment.start_sec }), { timeout: 180_000, maxBuffer: 4 * 1024 * 1024 });
  }
  await execute(ffmpeg, buildExtractTailArgs(middle
    ? { input, output: tail, cutPointSec: tailStartSec }
    : { input, output: tail, cutFrame: frame, cutPointSec: tailStartSec }), { timeout: 180_000, maxBuffer: 4 * 1024 * 1024 });
  await execute(ffmpeg, buildExtractAudioArgs({ input, output: audio }), { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
  const previewTime = (middle ? segment.start_sec : 0) + Math.min(0.5, hookDuration / 2);
  await execute(ffmpeg, buildPreviewFrameArgs({ input, output: preview, time: previewTime }), { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 });
  return {
    probe,
    scenes,
    cut_point_sec: tailStartSec,
    cut_frame: frame,
    hook_duration_sec: hookDuration,
    hook_type: vision.hook_type,
    text_layers: vision.layers,
    status: vision.status,
    vision_source: vision.source,
    insert_position: segment.position,
    insert_start_sec: segment.start_sec,
    insert_end_sec: middle ? segment.end_sec : tailStartSec,
    insert_reason: segment.reason,
    head_path: head,
    tail_path: tail,
    audio_path: audio,
    preview_path: preview,
  };
}

/**
 * Заменяемый кусок из claim шаблона. Нет поля, нет head или кривые времена — начало
 * (шаблоны, разобранные до этого PR, собираются как раньше).
 */
export function segmentFromClaim(reach, { hasHead = false } = {}) {
  const segment = normalizeInsertSegment({
    position: reach?.insert_position ?? "start",
    start_sec: reach?.insert_start_sec,
    end_sec: reach?.insert_end_sec ?? reach?.cut_point_sec,
  });
  if (segment?.position === "middle" && hasHead) return segment;
  return { position: "start", start_sec: 0, end_sec: null };
}

export async function renderReachReel({
  backing,
  head,
  insertPosition,
  insertStartSec,
  insertEndSec,
  tail,
  audio,
  output,
  cutFrame: frame,
  cutPointSec,
  backingDuration,
  layers,
  ffmpeg = "ffmpeg",
  fontBold,
  fontRegular,
  workdir,
} = {}) {
  const bold = fontBold || await resolveFontFile();
  const regular = fontRegular || bold;
  const middle = insertPosition === "middle" && Boolean(head);
  const hook = middle
    ? hookLayersOnly(layersForSegment(layers, { position: "middle", start_sec: insertStartSec, end_sec: insertEndSec }))
    : hookLayersOnly(layers);
  await mkdir(workdir, { recursive: true });
  const lineFiles = [];
  for (let i = 0; i < hook.length; i += 1) {
    const file = join(workdir, `layer-${i + 1}.txt`);
    await writeFile(file, hook[i].content, "utf8");
    lineFiles.push(file);
  }
  const args = buildReachRenderArgs({
    backing,
    head: middle ? head : undefined,
    insertPosition: middle ? "middle" : "start",
    insertStartSec,
    insertEndSec,
    tail,
    audio,
    output,
    cutFrame: frame,
    cutPointSec,
    backingDuration,
    layers: hook,
    fontFiles: { bold, regular },
    lineFiles,
  });
  await execute(ffmpeg, args, { timeout: 300_000, maxBuffer: 8 * 1024 * 1024 });
  return { output, args };
}

export { pickBackingAsset };
