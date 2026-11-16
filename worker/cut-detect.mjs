/**
 * Точка среза охватного ролика: первый заметный монтажный стык
 * после короткого хука. Чистая логика отдельно от ffmpeg — её покрывают юнит-тесты.
 */

export const SCENE_THRESHOLD = 0.25;
export const MIN_HOOK_SEC = 0.8;
export const MAX_HOOK_SEC = 8;
export const MAX_HOOK_RATIO = 0.45;
export const FALLBACK_HOOK_SEC = 3;

/** Выражение ffmpeg select для смены сцены. */
export function sceneSelect(threshold = SCENE_THRESHOLD) {
  return `select='gt(scene,${threshold})'`;
}

/**
 * Из лога showinfo (stderr ffmpeg) достаём pts_time каждой выбранной сцены.
 */
export function parseSceneTimestamps(log) {
  if (!log) return [];
  const times = [];
  const re = /pts_time:(\d+(?:\.\d+)?)/g;
  let match;
  while ((match = re.exec(String(log)))) {
    const value = Number(match[1]);
    if (Number.isFinite(value)) times.push(value);
  }
  return times;
}

export function maxHookWindow(duration, { maxHookSec = MAX_HOOK_SEC, maxHookRatio = MAX_HOOK_RATIO } = {}) {
  if (!Number.isFinite(duration) || duration <= 0) return maxHookSec;
  return Math.max(0, Math.min(maxHookSec, duration * maxHookRatio, duration - 0.2));
}

/**
 * Выбирает секунду среза: первая сцена в окне [minHook, maxHook], иначе запасной вариант.
 * Результат можно округлить к кадру через cutFrame.
 */
export function pickCutPoint(sceneTimes, duration, options = {}) {
  const minHook = options.minHookSec ?? MIN_HOOK_SEC;
  const maxHook = maxHookWindow(duration, options);
  const windowMax = Math.max(minHook, maxHook);
  const inWindow = (Array.isArray(sceneTimes) ? sceneTimes : [])
    .filter((time) => Number.isFinite(time) && time >= minHook && time <= windowMax)
    .sort((a, b) => a - b);
  if (inWindow.length) return inWindow[0];
  const fallback = Math.min(FALLBACK_HOOK_SEC, windowMax, Math.max(minHook, (Number(duration) || 0) * 0.2));
  return fallback;
}

export function cutFrame(cutSec, fps) {
  const rate = Number(fps) > 0 ? Number(fps) : 30;
  return Math.max(0, Math.round(Number(cutSec) * rate));
}

export function cutSecondsFromFrame(frame, fps) {
  const rate = Number(fps) > 0 ? Number(fps) : 30;
  return Math.max(0, Number(frame) / rate);
}

function parseFrameRate(value) {
  if (!value || value === "0/0") return 30;
  if (typeof value === "number" && value > 0) return value;
  const text = String(value);
  const frac = /^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(text);
  if (frac) {
    const den = Number(frac[2]);
    const num = Number(frac[1]);
    if (den) return num / den;
  }
  const n = Number(text);
  return n > 0 ? n : 30;
}

/**
 * Разбирает компактный вывод ffprobe (-of json).
 */
export function parseProbe(json) {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  const streams = data?.streams ?? [];
  const video = streams.find((stream) => stream.codec_type === "video") ?? {};
  const audio = streams.find((stream) => stream.codec_type === "audio") ?? null;
  const duration = Number(video.duration || data?.format?.duration || 0);
  const fps = parseFrameRate(video.avg_frame_rate);
  return {
    duration,
    fps,
    width: Number(video.width) || 0,
    height: Number(video.height) || 0,
    hasAudio: Boolean(audio),
    nbFrames: Number(video.nb_frames) || (duration && fps ? Math.round(duration * fps) : 0),
  };
}

/**
 * Аргументы ffmpeg: вывести сцены в showinfo (stderr), без файлов кадров.
 */
export function sceneDetectArgs(input, { threshold = SCENE_THRESHOLD } = {}) {
  return [
    "-hide_banner",
    "-i", input,
    "-vf", `${sceneSelect(threshold)},showinfo`,
    "-an",
    "-f", "null",
    "-",
  ];
}

export function probeArgs(input) {
  return [
    "-v", "error",
    "-show_entries", "format=duration,size",
    "-show_entries", "stream=codec_type,codec_name,width,height,avg_frame_rate,nb_frames,duration",
    "-of", "json",
    input,
  ];
}
