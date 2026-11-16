/**
 * Локальный и воркерный конвейер: разбор исходника и сборка охватного ролика.
 * Instagram-исходники допустимы только в локальном тесте, в продуктовую базу не пишутся.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cutFrame, parseProbe, parseSceneTimestamps, pickCutPoint, probeArgs, sceneDetectArgs } from "./cut-detect.mjs";
import { recognizeReachHook } from "./reach-vision.mjs";
import {
  buildExtractAudioArgs,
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

export async function analyzeReachSource(input, {
  workdir,
  ffmpeg = "ffmpeg",
  ffprobe = "ffprobe",
  manualLayers,
  manualHookType,
  env = process.env,
} = {}) {
  const probe = await runFfprobe(input, { ffprobe });
  const log = await sceneLog(input, { ffmpeg });
  const scenes = parseSceneTimestamps(log);
  const cutPointSec = pickCutPoint(scenes, probe.duration);
  const frame = cutFrame(cutPointSec, probe.fps);
  const hookDuration = frame / probe.fps;
  await mkdir(workdir, { recursive: true });
  const tail = join(workdir, "tail.mp4");
  const audio = join(workdir, "audio.m4a");
  const preview = join(workdir, "preview.png");
  await execute(ffmpeg, buildExtractTailArgs({ input, output: tail, cutFrame: frame, cutPointSec }), { timeout: 180_000, maxBuffer: 4 * 1024 * 1024 });
  await execute(ffmpeg, buildExtractAudioArgs({ input, output: audio }), { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
  await execute(ffmpeg, buildPreviewFrameArgs({ input, output: preview, time: Math.min(0.5, hookDuration / 2) }), { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 });
  const vision = await recognizeReachHook({ manualLayers, manualHookType, env });
  return {
    probe,
    scenes,
    cut_point_sec: hookDuration,
    cut_frame: frame,
    hook_duration_sec: hookDuration,
    hook_type: vision.hook_type,
    text_layers: vision.layers,
    status: vision.status,
    vision_source: vision.source,
    tail_path: tail,
    audio_path: audio,
    preview_path: preview,
  };
}

export async function renderReachReel({
  backing,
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
  const hook = hookLayersOnly(layers);
  await mkdir(workdir, { recursive: true });
  const lineFiles = [];
  for (let i = 0; i < hook.length; i += 1) {
    const file = join(workdir, `layer-${i + 1}.txt`);
    await writeFile(file, hook[i].content, "utf8");
    lineFiles.push(file);
  }
  const args = buildReachRenderArgs({
    backing,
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
