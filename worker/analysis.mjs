import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { chooseTextStyle, lumaStats } from "./contrast.mjs";
import { FRAME_HEIGHT, FRAME_WIDTH } from "./overlay.mjs";

/**
 * Замер яркости фона под текстом до рендера. Один вызов ffprobe (длительность) и один ffmpeg:
 * N кадров по ролику, каждый приводится к кадру 1080×1920 (как в рендере), уменьшается до
 * 108×192 усреднением (1 пиксель = блок 10×10) и отдаётся сырыми байтами gray.
 * Любая ошибка → null: рендер идёт в нынешнем стиле, анализ не может уронить партию.
 */

const run = promisify(execFile);
export const SAMPLE_COUNT = 5;
export const SAMPLE_SCALE = 10;
export const SAMPLE_WIDTH = FRAME_WIDTH / SAMPLE_SCALE;
export const SAMPLE_HEIGHT = FRAME_HEIGHT / SAMPLE_SCALE;
export const ANALYSIS_TIMEOUT_MS = 20000;

/** Моменты кадров: равномерно по ролику без самых краёв. Нет длительности (фото) → один кадр. */
export function sampleTimes(duration, count = SAMPLE_COUNT) {
  if (!Number.isFinite(duration) || duration <= 0.5) return [0];
  return Array.from({ length: count }, (_, i) => Math.round(((i + 0.5) / count) * duration * 1000) / 1000);
}

/** Аргументы ffmpeg: по входу на момент (-ss до -i — быстрый поиск), кадры стопкой по вертикали. */
export function analysisArgs(input, times, { image = false } = {}) {
  const args = ["-hide_banner", "-loglevel", "error", "-nostdin"];
  // Фото: без -ss — ffmpeg 5.1 на image2 с -ss не отдаёт кадр.
  if (image) args.push("-i", input);
  else for (const t of times) args.push("-ss", String(t), "-i", input);
  const chains = times.map((_, i) =>
    `[${i}:v]scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:force_original_aspect_ratio=increase,crop=${FRAME_WIDTH}:${FRAME_HEIGHT},` +
    `scale=${SAMPLE_WIDTH}:${SAMPLE_HEIGHT}:flags=area,format=gray,trim=end_frame=1,setpts=PTS-STARTPTS[s${i}]`,
  );
  const stack = times.length > 1
    ? `${times.map((_, i) => `[s${i}]`).join("")}vstack=inputs=${times.length}[out]`
    : "[s0]null[out]";
  args.push("-filter_complex", [...chains, stack].join(";"), "-map", "[out]", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1");
  return args;
}

/** Пиксели региона (координаты кадра 1080×1920) из стопки уменьшенных кадров. */
export function regionPixels(raw, frames, region) {
  const x0 = Math.max(0, Math.floor(region.x / SAMPLE_SCALE));
  const y0 = Math.max(0, Math.floor(region.y / SAMPLE_SCALE));
  const x1 = Math.min(SAMPLE_WIDTH, Math.ceil((region.x + region.w) / SAMPLE_SCALE));
  const y1 = Math.min(SAMPLE_HEIGHT, Math.ceil((region.y + region.h) / SAMPLE_SCALE));
  const out = [];
  for (let f = 0; f < frames; f += 1) {
    for (let y = y0; y < y1; y += 1) {
      const row = (f * SAMPLE_HEIGHT + y) * SAMPLE_WIDTH;
      for (let x = x0; x < x1; x += 1) out.push(raw[row + x]);
    }
  }
  return out;
}

export async function probeDuration(input, { ffprobe = "ffprobe", timeout = ANALYSIS_TIMEOUT_MS } = {}) {
  try {
    const { stdout } = await run(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", input], { timeout });
    const value = Number.parseFloat(String(stdout).trim());
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Статистика яркости по регионам: { hook: stats, watermark: stats }. null — анализ не удался.
 */
export async function analyzeRegions(input, regions, options = {}) {
  const { ffmpeg = "ffmpeg", ffprobe = "ffprobe", timeout = ANALYSIS_TIMEOUT_MS, count = SAMPLE_COUNT, image = false } = options;
  try {
    if (image) {
      // Фото — один кадр, длительность не нужна.
      const raw = await grab(ffmpeg, input, [0], timeout, true);
      if (raw.length < SAMPLE_WIDTH * SAMPLE_HEIGHT) return null;
      const result = {};
      for (const [name, region] of Object.entries(regions)) result[name] = lumaStats(regionPixels(raw, 1, region));
      return result;
    }
    const duration = options.duration ?? await probeDuration(input, { ffprobe, timeout });
    let times = sampleTimes(duration, count);
    let raw = await grab(ffmpeg, input, times, timeout);
    const frameBytes = SAMPLE_WIDTH * SAMPLE_HEIGHT;
    if (raw.length < frameBytes * times.length && times.length > 1) {
      // Длительность врёт (битый контейнер) — хотя бы первый кадр.
      times = [0];
      raw = await grab(ffmpeg, input, times, timeout);
    }
    if (raw.length < frameBytes * times.length) return null;
    const result = {};
    for (const [name, region] of Object.entries(regions)) {
      result[name] = lumaStats(regionPixels(raw, times.length, region));
    }
    return result;
  } catch {
    return null;
  }
}

async function grab(ffmpeg, input, times, timeout, image = false) {
  const { stdout } = await run(ffmpeg, analysisArgs(input, times, { image }), { encoding: "buffer", timeout, maxBuffer: 16 * 1024 * 1024 });
  return stdout;
}

/** Стили для buildVideoFilter по результату анализа; без анализа — пусто (нынешний вид). */
export function stylesFromAnalysis(analysis) {
  if (!analysis) return {};
  const styles = {};
  if (analysis.hook) styles.hook = chooseTextStyle(analysis.hook, { kind: "hook" });
  if (analysis.watermark) styles.watermark = chooseTextStyle(analysis.watermark, { kind: "watermark" });
  return styles;
}
