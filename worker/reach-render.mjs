import { IG_REELS_SAFE_TOP, IG_REELS_SAFE_BOTTOM, IG_FRAME_HEIGHT } from "./ig-content-sizes.mjs";
/**
 * Сборка охватного ролика: подложка клиента вместо заменяемого куска
 * (начало или середина — см. reach-segment.mjs),
 * сохранённые текстовые слои (Noto Sans, кириллица, позиция/стиль/тайминг),
 * исходный хвост и оригинальная аудиодорожка без перекодирования.
 * Команды ffmpeg 5.1 (Debian 12): без text_align, enable=between допустим.
 */

import { FRAME_HEIGHT, FRAME_WIDTH, escapeFilterPath } from "./overlay.mjs";
import { CLEAN_METADATA_ARGS } from "./clean-metadata.mjs";

export const REACH_CRF = 22;
export const REACH_PRESET = "medium";

/** Выбирает подложку: для хука-человека предпочтительна talking_head. */
export function pickBackingAsset(assets, hookType) {
  const list = Array.isArray(assets) ? assets.filter(Boolean) : [];
  if (!list.length) return null;
  if (hookType === "person") {
    const talking = list.find((asset) => asset.backing_kind === "talking_head");
    if (talking) return talking;
  }
  return list[0];
}

/** Цвет для drawtext ffmpeg 5.1: white, black@0.45 или 0xRRGGBB / 0xRRGGBB@a */
export function ffmpegColor(value, alpha) {
  if (value == null || value === "") {
    if (alpha == null) return "white";
    return `white@${Number(alpha)}`;
  }
  let text = String(value).trim();
  let a = alpha;
  const split = /^(#[0-9a-fA-F]{6}|0x[0-9a-fA-F]{6}|[a-zA-Z]+)(?:@([\d.]+))?$/.exec(text);
  if (split) {
    text = split[1];
    if (split[2] != null && a == null) a = Number(split[2]);
  }
  if (text.startsWith("#") && text.length === 7) text = `0x${text.slice(1)}`;
  if (a == null || a === 1) return text;
  return `${text}@${a}`;
}

function escapeEnable(start, end) {
  const from = Number.isFinite(Number(start)) ? Number(start) : 0;
  if (end == null || !Number.isFinite(Number(end))) return `gte(t,${from})`;
  return `between(t,${from},${Number(end)})`;
}

function layerX(layer) {
  const x = Number(layer.x);
  const coord = Number.isFinite(x) ? x : 0.5;
  if (layer.align === "left") return `w*${coord}`;
  if (layer.align === "right") return `w*${coord}-text_w`;
  return `w*${coord}-text_w/2`;
}

function layerY(layer) {
  const y = Number(layer.y);
  const coord = Number.isFinite(y) ? y : IG_REELS_SAFE_TOP / IG_FRAME_HEIGHT;
  // Верх текста не выше безопасной зоны Reels (250 px из 1920).
  const safe = Math.max(coord, IG_REELS_SAFE_TOP / IG_FRAME_HEIGHT);
  const lines = String(layer.content ?? "").split("\n").length;
  const fontsize = Math.max(8, Math.round(Number(layer.font_size) || 64));
  const blockH = Math.round(lines * fontsize * 1.25 + (layer.box_color ? 24 : 8));
  // Низ блока не ниже безопасной зоны (420 px снизу).
  const maxTop = IG_FRAME_HEIGHT - IG_REELS_SAFE_BOTTOM - blockH;
  const topPx = Math.min(Math.round(safe * IG_FRAME_HEIGHT), Math.max(IG_REELS_SAFE_TOP, maxTop));
  return String(topPx);
}

/**
 * Один drawtext для слоя хука. Текст читается из textfile (кириллица, спецсимволы).
 * Только опции ffmpeg 5.1.
 */
export function drawtextLayer(layer, { fontFile, textFile, defaultEnd } = {}) {
  const fontsize = Math.max(8, Math.round(Number(layer.font_size) || 64));
  const fontcolor = ffmpegColor(layer.font_color ?? "white");
  const parts = [
    `drawtext=fontfile=${escapeFilterPath(fontFile)}`,
    `textfile=${escapeFilterPath(textFile)}`,
    `fontsize=${fontsize}`,
    `fontcolor=${fontcolor}`,
    `x=${layerX(layer)}`,
    `y=${layerY(layer)}`,
    `enable='${escapeEnable(layer.start_sec, layer.end_sec ?? defaultEnd)}'`,
  ];
  if (Number(layer.stroke_width) > 0) {
    parts.push(`borderw=${Number(layer.stroke_width)}`);
    parts.push(`bordercolor=${ffmpegColor(layer.stroke_color ?? "black")}`);
  }
  if (layer.box_color) {
    const boxAlpha = layer.box_alpha == null ? 0.45 : Number(layer.box_alpha);
    parts.push("box=1", `boxcolor=${ffmpegColor(layer.box_color, boxAlpha)}`, "boxborderw=12");
  }
  return parts.join(":");
}

export function hookLayersOnly(layers) {
  return (Array.isArray(layers) ? layers : []).filter((layer) => (layer.region ?? "hook") === "hook");
}

/** Масштаб подложки или хвоста в 1080×1920 / 30 fps. */
export function scaleChain() {
  return [
    `scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:force_original_aspect_ratio=increase`,
    `crop=${FRAME_WIDTH}:${FRAME_HEIGHT}`,
    "setsar=1",
    "fps=30",
    "format=yuv420p",
  ].join(",");
}

/** Сначала обрезаем хук, затем рисуем текст — тайминг enable=between идёт от нуля. */
export function hookTrimChain({ cutFrame, cutPointSec } = {}) {
  if (Number.isInteger(cutFrame)) return `trim=end_frame=${cutFrame},setpts=PTS-STARTPTS,settb=AVTB`;
  return `trim=duration=${cutPointSec},setpts=PTS-STARTPTS,settb=AVTB`;
}

export function hookTextChain({ layers = [], fontFiles = {}, lineFiles = [], hookDuration } = {}) {
  const parts = [];
  hookLayersOnly(layers).forEach((layer, index) => {
    const weight = layer.font_weight === "regular" ? "regular" : "bold";
    const fontFile = fontFiles[weight] || fontFiles.bold || fontFiles.regular;
    const textFile = lineFiles[index];
    if (!fontFile || !textFile) return;
    parts.push(drawtextLayer(layer, { fontFile, textFile, defaultEnd: hookDuration }));
  });
  return parts.join(",");
}

/**
 * Цепочка фильтров для видео хука: масштаб, обрезка по длительности, текстовые слои.
 */
export function hookVideoChain(options = {}) {
  const parts = [scaleChain(), hookTrimChain(options)];
  const text = hookTextChain(options);
  if (text) parts.push(text);
  return parts.join(",");
}

export function tailVideoChain() {
  return scaleChain();
}

/**
 * Полный filter_complex: [0] подложка, [1] хвост. Аудио не трогаем.
 */
export function buildReachFilterComplex(options = {}) {
  const hook = `${hookVideoChain(options)}[hook]`;
  const tail = `${tailVideoChain()},setpts=PTS-STARTPTS,settb=AVTB[tail]`;
  const concat = "[hook][tail]concat=n=2:v=1:a=0,fps=30,setpts=PTS-STARTPTS,setsar=1[v]";
  return `[0:v]${hook};[1:v]${tail};${concat}`;
}

/**
 * Кусок «середина»: [1] начало исходника до куска (head), [0] подложка на длину
 * куска с текстом, [2] хвост после куска. Аудио исходника идёт целиком отдельно.
 */
export function buildReachMiddleFilterComplex(options = {}) {
  const head = `[1:v]${tailVideoChain()},setpts=PTS-STARTPTS,settb=AVTB[head]`;
  const mid = `[0:v]${hookVideoChain(options)}[hook]`;
  const tail = `[2:v]${tailVideoChain()},setpts=PTS-STARTPTS,settb=AVTB[tail]`;
  const concat = "[head][hook][tail]concat=n=3:v=1:a=0,fps=30,setpts=PTS-STARTPTS,setsar=1[v]";
  return `${head};${mid};${tail};${concat}`;
}

/** Кадры заменяемого куска при 30 fps: границы округляем так же, как head и хвост. */
export function middleSegmentFrames(startSec, endSec) {
  return Math.max(1, Math.round(Number(endSec) * 30) - Math.round(Number(startSec) * 30));
}

export function needsBackingLoop(backingDuration, hookDuration) {
  return Number(backingDuration) > 0 && Number(hookDuration) > 0 && Number(backingDuration) + 0.05 < Number(hookDuration);
}

/**
 * Аргументы ffmpeg для генерации: подложка, хвост, оригинальное аудио (-c:a copy).
 * Если подложка короче хука — зациклить (-stream_loop -1) и обрезать по кадрам.
 */
export function buildReachRenderArgs({
  backing,
  tail,
  audio,
  output,
  cutFrame,
  cutPointSec,
  backingDuration,
  layers,
  fontFiles,
  lineFiles,
  head,
  insertPosition,
  insertStartSec,
  insertEndSec,
} = {}) {
  if (insertPosition === "middle" && head) {
    return buildReachMiddleRenderArgs({
      backing, head, tail, audio, output, backingDuration, layers, fontFiles, lineFiles,
      insertStartSec, insertEndSec,
    });
  }
  const hookDuration = Number.isInteger(cutFrame) ? cutFrame / 30 : Number(cutPointSec);
  const loop = needsBackingLoop(backingDuration, hookDuration);
  const input = [];
  if (loop) input.push("-stream_loop", "-1");
  input.push("-i", backing, "-i", tail, "-i", audio);
  const filter = buildReachFilterComplex({
    layers, fontFiles, lineFiles, cutFrame, cutPointSec, hookDuration,
  });
  return [
    "-y",
    "-hide_banner",
    ...input,
    "-filter_complex", filter,
    "-map", "[v]",
    "-map", "2:a",
    "-r", "30",
    "-c:v", "libx264",
    "-preset", REACH_PRESET,
    "-crf", String(REACH_CRF),
    "-pix_fmt", "yuv420p",
    "-profile:v", "high",
    "-level", "4.2",
    "-c:a", "copy",
    ...CLEAN_METADATA_ARGS,
    "-movflags", "+faststart",
    output,
  ];
}

function encodeArgs(output) {
  return [
    "-r", "30",
    "-c:v", "libx264",
    "-preset", REACH_PRESET,
    "-crf", String(REACH_CRF),
    "-pix_fmt", "yuv420p",
    "-profile:v", "high",
    "-level", "4.2",
    "-c:a", "copy",
    ...CLEAN_METADATA_ARGS,
    "-movflags", "+faststart",
    output,
  ];
}

/**
 * Середина: head + подложка на длину куска + хвост, аудио исходника целиком (-c:a copy),
 * поэтому музыка идёт без разрыва.
 */
export function buildReachMiddleRenderArgs({
  backing,
  head,
  tail,
  audio,
  output,
  backingDuration,
  layers,
  fontFiles,
  lineFiles,
  insertStartSec,
  insertEndSec,
} = {}) {
  const frames = middleSegmentFrames(insertStartSec, insertEndSec);
  const hookDuration = frames / 30;
  const loop = needsBackingLoop(backingDuration, hookDuration);
  const input = [];
  if (loop) input.push("-stream_loop", "-1");
  input.push("-i", backing, "-i", head, "-i", tail, "-i", audio);
  const filter = buildReachMiddleFilterComplex({
    layers, fontFiles, lineFiles, cutFrame: frames, hookDuration,
  });
  return [
    "-y",
    "-hide_banner",
    ...input,
    "-filter_complex", filter,
    "-map", "[v]",
    "-map", "3:a",
    ...encodeArgs(output),
  ];
}

/** Начало исходника до заменяемого куска (видео без звука) — только для «середины». */
export function buildExtractHeadArgs({ input, output, endSec } = {}) {
  return [
    "-y", "-hide_banner",
    "-i", input,
    "-t", String(Math.max(0, Number(endSec) || 0)),
    "-an",
    "-c:v", "libx264",
    "-preset", "fast",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    ...CLEAN_METADATA_ARGS,
    "-movflags", "+faststart",
    output,
  ];
}

/** Вырезать хвост (видео без звука) начиная с кадра среза. */
export function buildExtractTailArgs({ input, output, cutPointSec, cutFrame } = {}) {
  const start = Number.isInteger(cutFrame) ? cutSecondsFromFrameSafe(cutFrame, 30) : Number(cutPointSec);
  return [
    "-y", "-hide_banner",
    "-ss", String(start),
    "-i", input,
    "-an",
    "-c:v", "libx264",
    "-preset", "fast",
    "-crf", "20",
    "-pix_fmt", "yuv420p",
    ...CLEAN_METADATA_ARGS,
    "-movflags", "+faststart",
    output,
  ];
}

function cutSecondsFromFrameSafe(frame, fps) {
  return Math.max(0, Number(frame) / (fps || 30));
}

/** Оригинальная аудиодорожка целиком, без перекодирования. */
export function buildExtractAudioArgs({ input, output } = {}) {
  return ["-y", "-hide_banner", "-i", input, "-vn", "-c:a", "copy", output];
}

export function buildPreviewFrameArgs({ input, output, time = 0 } = {}) {
  return ["-y", "-hide_banner", "-ss", String(time), "-i", input, "-frames:v", "1", "-vf", `scale=${FRAME_WIDTH}:${FRAME_HEIGHT}:force_original_aspect_ratio=increase,crop=${FRAME_WIDTH}:${FRAME_HEIGHT}`, output];
}

/** Пути объектов в бакете reach-templates. */
export function reachObjectPaths(templateId, ownerUserId) {
  const folder = ownerUserId ? `${ownerUserId}/${templateId}` : `library/${templateId}`;
  return {
    source: `${folder}/source.mp4`,
    head: `${folder}/head.mp4`,
    tail: `${folder}/tail.mp4`,
    audio: `${folder}/audio.m4a`,
    preview: `${folder}/preview.png`,
  };
}
