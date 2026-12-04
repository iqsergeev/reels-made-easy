/**
 * Трендовый трек в сценарном ролике (1.168): трек обрезается по длине ролика, в начале короткое
 * нарастание, в конце плавное затухание, и вшивается в видео. Звук подложки остаётся тихо под
 * музыкой. Только опции ffmpeg 5.1 (Debian 12). Видео не перекодируется (-c:v copy).
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CLEAN_METADATA_ARGS } from "./clean-metadata.mjs";

const execute = promisify(execFile);

export const MUSIC_VOLUME = 0.85;
export const SOURCE_VOLUME_UNDER_MUSIC = 0.25;
export const MUSIC_FADE_IN = 0.3;
export const MUSIC_FADE_OUT = 1.5;

/** Длительность и есть ли звук: ffprobe -of json. */
export function parseMediaProbe(stdout) {
  let data = {};
  try {
    data = JSON.parse(String(stdout ?? "{}"));
  } catch {
    data = {};
  }
  const streams = Array.isArray(data.streams) ? data.streams : [];
  const duration = Number(data.format?.duration);
  return {
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
    hasAudio: streams.some((s) => s?.codec_type === "audio"),
  };
}

export async function probeMedia(file, { ffprobe = "ffprobe" } = {}) {
  const { stdout } = await execute(ffprobe, ["-v", "error", "-show_entries", "format=duration:stream=codec_type", "-of", "json", file], {
    timeout: 60_000,
    maxBuffer: 2 * 1024 * 1024,
  });
  return parseMediaProbe(stdout);
}

/** Аргументы ffmpeg: видео как есть, звук - трек (обрезка + затухание) поверх тихого звука подложки. */
export function musicMixArgs({ video, track, output, duration, hasAudio }) {
  const d = Math.max(1, Number(duration) || 1);
  const fadeOut = Math.min(MUSIC_FADE_OUT, d / 3);
  const fadeStart = Math.max(0, d - fadeOut);
  const music =
    `[1:a]atrim=0:${d.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=stereo,` +
    `volume=${MUSIC_VOLUME},afade=t=in:st=0:d=${MUSIC_FADE_IN},afade=t=out:st=${fadeStart.toFixed(3)}:d=${fadeOut.toFixed(3)}`;
  const filter = hasAudio
    ? `${music}[m];[0:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${SOURCE_VOLUME_UNDER_MUSIC}[s];` +
      `[s][m]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`
    : `${music},apad[a]`;
  return [
    "-y",
    "-i", video,
    "-stream_loop", "-1", "-i", track,
    "-filter_complex", filter,
    "-map", "0:v:0", "-map", "[a]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "160k",
    "-t", d.toFixed(3),
    ...CLEAN_METADATA_ARGS,
    "-movflags", "+faststart",
    output,
  ];
}

/**
 * Вшивает трек в готовый ролик. Ошибка - бросает: вызывающий оставляет ролик без трека.
 * Возвращает путь к новому файлу.
 */
export async function mixMusic({ video, track, output, ffmpeg = "ffmpeg", ffprobe = "ffprobe" }) {
  const info = await probeMedia(video, { ffprobe });
  if (!info.duration) throw new Error("Could not read reel duration");
  await execute(ffmpeg, musicMixArgs({ video, track, output, duration: info.duration, hasAudio: info.hasAudio }), {
    timeout: 5 * 60_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  return output;
}
