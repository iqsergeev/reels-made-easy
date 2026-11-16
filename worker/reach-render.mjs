/**
 * Сборка охватного ролика: подложка клиента на длительность хука,
 * сохранённые текстовые слои (Noto Sans, кириллица, позиция/стиль/тайминг),
 * исходный хвост и оригинальная аудиодорожка без перекодирования.
 * Команды ffmpeg 5.1 (Debian 12): без text_align, enable=between допустим.
 */

import { FRAME_HEIGHT, FRAME_WIDTH, escapeFilterPath } from "./overlay.mjs";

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
  const coord = Number.isFinite(y) ? y : 0.12;
  return `h*${coord}`;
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
} = {}) {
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
    tail: `${folder}/tail.mp4`,
    audio: `${folder}/audio.m4a`,
    preview: `${folder}/preview.png`,
  };
}
