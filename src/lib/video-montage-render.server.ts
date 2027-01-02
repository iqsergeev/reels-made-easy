import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { IG_FRAME_HEIGHT, IG_FRAME_WIDTH } from "./ig-content-sizes";

const exec = promisify(execFile);

async function run(cmd: string, args: string[], timeout = 240_000): Promise<string> {
  const { stdout } = await exec(cmd, args, { timeout, maxBuffer: 16 * 1024 * 1024 });
  return String(stdout);
}

export async function probeMontageStreams(
  file: string,
): Promise<{ video: number; audio: number; format: number }> {
  const raw = await run(
    "ffprobe",
    ["-v", "error", "-show_streams", "-show_format", "-of", "json", file],
    30_000,
  );
  const data = JSON.parse(raw) as {
    streams?: Array<{ codec_type?: string; duration?: string }>;
    format?: { duration?: string };
  };
  const video = data.streams?.find((s) => s.codec_type === "video");
  const audio = data.streams?.find((s) => s.codec_type === "audio");
  return {
    video: Number(video?.duration ?? 0) || 0,
    audio: Number(audio?.duration ?? 0) || 0,
    format: Number(data.format?.duration ?? 0) || 0,
  };
}

/** Максимальное приближение врезки-акцента. */
export const MONTAGE_HIGHLIGHT_ZOOM = 1.06;

/**
 * Плавная врезка-акцент: масштаб равен 1.0 на обоих стыках, мягко доходит до 1.06
 * к середине фрагмента и возвращается к 1.0, поэтому на склейке нет скачка кадра.
 * Если в исходнике уже есть вшитый текст, приближение не применяется, чтобы не обрезать текст.
 */
export function montageHighlightZoomFilter(input: {
  isHighlight: boolean;
  sourceTextDetected: boolean;
  durationSec: number;
}): string {
  if (!input.isHighlight || input.sourceTextDetected) return "";
  const dur = Math.max(0.2, input.durationSec);
  if (dur < 0.8) return "";
  const amp = (MONTAGE_HIGHLIGHT_ZOOM - 1).toFixed(3);
  const z = "(1+" + amp + "*pow(sin(PI*t/" + dur.toFixed(3) + "),2))";
  return ",scale=w='trunc(iw*" + z + "/2)*2':h='trunc(ih*" + z + "/2)*2':eval=frame,crop=" + IG_FRAME_WIDTH + ":" + IG_FRAME_HEIGHT;
}

/** Нарезает фрагмент, дополняя отсутствующие кадры или звук до одинаковой длительности. */
export async function renderMontageSegment(input: {
  srcPath: string;
  outPath: string;
  startSec: number;
  endSec: number;
  hasAudio: boolean;
  isHighlight?: boolean;
  sourceDurationSec?: number;
  /** В исходнике уже есть вшитый текст: приближение тогда не применяется, чтобы текст не обрезался. */
  sourceTextDetected?: boolean;
}): Promise<void> {
  const frames = Math.max(1, Math.round((input.endSec - input.startSec) * 30));
  const dur = frames / 30;
  const d = dur.toFixed(6);
  const zoomFilter = montageHighlightZoomFilter({
    isHighlight: Boolean(input.isHighlight),
    sourceTextDetected: Boolean(input.sourceTextDetected),
    durationSec: dur,
  });

  const args = [
    "-y",
    "-ss",
    input.startSec.toFixed(3),
    "-t",
    (dur + 0.5).toFixed(6),
    "-i",
    input.srcPath,
  ];
  if (!input.hasAudio) {
    args.push(
      "-f",
      "lavfi",
      "-t",
      (dur + 0.5).toFixed(6),
      "-i",
      "anullsrc=channel_layout=stereo:sample_rate=44100",
    );
  }
  args.push(
    "-map",
    "0:v:0",
    "-map",
    input.hasAudio ? "0:a:0" : "1:a:0",
    "-vf",
    `scale=${IG_FRAME_WIDTH}:${IG_FRAME_HEIGHT}:force_original_aspect_ratio=increase,crop=${IG_FRAME_WIDTH}:${IG_FRAME_HEIGHT},setsar=1,fps=30${zoomFilter},format=yuv420p,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop=60,trim=end_frame=${frames},setpts=PTS-STARTPTS`,
    "-af",
    `aformat=sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS,apad,atrim=duration=${d},asetpts=PTS-STARTPTS`,
    "-t",
    d,
    "-threads",
    "2",
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "21",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    input.outPath,
  );
  await run("ffmpeg", args, 120_000);
}

/** Выравнивает окончание звука и изображения, не захватывая лишний звук после видео. */
export async function synchronizeMontageAV(
  file: string,
  outPath: string,
  expectedDuration?: number,
  fadeAudioFrom?: number,
): Promise<number> {
  const streams = await probeMontageStreams(file);
  const rawTarget =
    expectedDuration && expectedDuration > 0 ? expectedDuration : streams.video || streams.format;
  const frames = Math.max(1, Math.round(rawTarget * 30));
  const target = frames / 30;
  const d = target.toFixed(6);

  const videoMatches = Math.abs(streams.video - target) < 0.002;
  const audioMatches = Math.abs(streams.audio - target) < 0.035;
  const needFade = fadeAudioFrom !== undefined && fadeAudioFrom < target - 0.05;
  if (videoMatches && audioMatches && !needFade) {
    const { promises: fs } = await import("node:fs");
    if (file !== outPath) await fs.copyFile(file, outPath);
    return target;
  }

  const args = ["-y", "-i", file, "-map", "0:v:0"];
  let audioFilter = `aformat=sample_rates=44100:channel_layouts=stereo,asetpts=PTS-STARTPTS,apad,atrim=duration=${d},asetpts=PTS-STARTPTS`;
  if (needFade && fadeAudioFrom !== undefined) {
    const st = Math.max(0, fadeAudioFrom, target - 0.35);
    audioFilter += `,afade=t=out:st=${st.toFixed(3)}:d=${Math.max(0.01, target - st).toFixed(3)}`;
  }

  if (!streams.audio) {
    // Звуковая дорожка создаётся для каждого фрагмента; это защита для старых основ.
    args.push(
      "-f",
      "lavfi",
      "-i",
      "anullsrc=channel_layout=stereo:sample_rate=44100",
      "-map",
      "1:a:0",
    );
  } else {
    args.push("-map", "0:a:0");
  }

  if (videoMatches) args.push("-c:v", "copy");
  else
    args.push(
      "-vf",
      `fps=30,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop=60,trim=end_frame=${frames},setpts=PTS-STARTPTS`,
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "21",
      "-pix_fmt",
      "yuv420p",
    );
  args.push(
    "-af",
    audioFilter,
    "-t",
    d,
    "-threads",
    "2",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "+faststart",
    outPath,
  );
  await run("ffmpeg", args);
  return target;
}
