/**
 * Сквозной 1-клик рендер видео-шаблона:
 * JSON-шаблон + аватар + голос + утверждённый текст ->
 * 1. Выравнивание слов (WhisperX / FFmpeg fallback)
 * 2. Детекция лица для безопасной позиции субтитров ниже подбородка (face-detect.mjs)
 * 3. Рендер слоя анимации/титров с альфа-каналом через HyperFrames (Apache-2.0)
 * 4. Композитинг в FFmpeg + микс голоса/музыки (-14 LUFS) + уникализация + clean-metadata.mjs
 * 5. Post-render QA через ffprobe (потоки, размеры, отсутствие метаданных/encoder)
 */

import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { CLEAN_METADATA_ARGS } from "./clean-metadata.mjs";
import { detectFaces } from "./face-detect.mjs";
import { alignScriptToAudio } from "./template-align.mjs";
import { renderHyperframesOverlay } from "./template-hyperframes.mjs";
import { resolveTemplateTimeline, validateTemplate } from "./template-schema.mjs";

const execute = promisify(execFile);

const FORBIDDEN_METADATA_KEYS = ["encoder", "comment", "title", "software", "artist", "copyright", "location", "com.apple.quicktime.software"];

/** Детерминированный или случайный генератор [0, 1) для воспроизводимой/уникальной уникализации. */
function makeRng(seed) {
  let state = typeof seed === "number"
    ? (seed >>> 0) || 0x9e3779b9
    : randomBytes(4).readUInt32BE(0) || 0x9e3779b9;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Рассчитывает индивидуальные параметры уникализации для конкретного рендера. */
export function buildUniquificationParams(config, seed) {
  if (!config?.enabled) {
    return {
      enabled: false,
      crf: 19,
      brightness: 0,
      contrast: 1,
      saturation: 1,
      noiseStrength: 0,
      audioTempo: 1,
      stripMetadata: config?.strip_metadata !== false,
    };
  }
  const rng = makeRng(seed);
  const randSigned = () => rng() * 2 - 1;
  const [crfMin, crfMax] = config.crf_range ?? [18, 21];
  const crf = Math.round(crfMin + rng() * Math.max(0, crfMax - crfMin));
  const brightness = Number((randSigned() * (config.brightness_jitter ?? 0.012)).toFixed(4));
  const contrast = Number((1 + randSigned() * (config.contrast_jitter ?? 0.02)).toFixed(4));
  const saturation = Number((1 + randSigned() * (config.saturation_jitter ?? 0.025)).toFixed(4));
  const noiseStrength = Math.max(0, Math.min(8, Math.round(config.noise_strength ?? 2)));
  const audioTempo = Number((1 + randSigned() * (config.audio_tempo_jitter ?? 0.004)).toFixed(4));

  return {
    enabled: true,
    crf,
    brightness,
    contrast,
    saturation,
    noiseStrength,
    audioTempo,
    stripMetadata: config.strip_metadata !== false,
  };
}

/** Вычисляет безопасную Y-координату субтитров (ниже подбородка, не на лице, внутри safe zone). */
export async function computeFaceSafeCaptionY(avatarVideoPath, template, workDir) {
  const { h } = template.canvas;
  const cap = template.captions;
  const defaultY = Math.round((cap.position.y_pct / 100) * h);
  const minY = Math.round(((cap.safe_zone.top_pct + 6) / 100) * h);
  const maxY = Math.round(((100 - cap.safe_zone.bottom_pct - 10) / 100) * h);

  if (!cap.position.avoid_face || !template.qa.no_caption_on_face) {
    return { captionY: Math.max(minY, Math.min(maxY, defaultY)), faceDetected: false };
  }

  try {
    const framePath = join(workDir, "face-probe.jpg");
    await execute(
      "ffmpeg",
      ["-y", "-hide_banner", "-ss", "0.5", "-i", avatarVideoPath, "-frames:v", "1", "-vf", `scale=${template.canvas.w}:${h}:force_original_aspect_ratio=increase,crop=${template.canvas.w}:${h}`, framePath],
      { timeout: 20_000 },
    );
    const faces = await detectFaces(framePath);
    if (!faces || faces.length === 0) {
      return { captionY: Math.max(minY, Math.min(maxY, defaultY)), faceDetected: false };
    }
    const mainFace = faces.sort((a, b) => (b.w * b.h) - (a.w * a.h))[0];
    const chinY = Math.round(mainFace.y + mainFace.h + 48);
    const safeY = Math.max(minY, Math.min(maxY, Math.max(defaultY, chinY)));
    return { captionY: safeY, faceDetected: true, faceBox: mainFace };
  } catch {
    return { captionY: Math.max(minY, Math.min(maxY, defaultY)), faceDetected: false };
  }
}

/** Проверяет готовый MP4 через ffprobe (потоки, разрешение, длительность, чистота метаданных). */
export async function verifyRenderedMp4(outputPath, { expectedWidth, expectedHeight, minDurationSec = 0.5 } = {}) {
  const { stdout } = await execute(
    "ffprobe",
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", outputPath],
    { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 },
  );
  const info = JSON.parse(stdout);
  const streams = Array.isArray(info.streams) ? info.streams : [];
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  const durationSec = Number.parseFloat(info.format?.duration ?? "0") || 0;
  const formatTags = info.format?.tags ?? {};
  const formatTagKeys = Object.keys(formatTags).map((k) => k.toLowerCase());
  const leakedTags = FORBIDDEN_METADATA_KEYS.filter((k) => formatTagKeys.includes(k));
  const allTagValues = [
    ...Object.values(formatTags),
    ...streams.flatMap((s) => Object.values(s.tags ?? {})),
  ].map((v) => String(v ?? ""));
  if (allTagValues.some((v) => /Lavf|Lavc\d/i.test(v))) {
    leakedTags.push("versioned_lavf_lavc");
  }
  const { size } = await stat(outputPath);

  const issues = [];
  if (!video) issues.push("Missing video stream");
  if (!audio) issues.push("Missing audio stream");
  if (expectedWidth && video && Number(video.width) !== expectedWidth) {
    issues.push(`Width mismatch: got ${video.width}, expected ${expectedWidth}`);
  }
  if (expectedHeight && video && Number(video.height) !== expectedHeight) {
    issues.push(`Height mismatch: got ${video.height}, expected ${expectedHeight}`);
  }
  if (durationSec < minDurationSec) {
    issues.push(`Duration too short: ${durationSec}s`);
  }
  if (leakedTags.length > 0) {
    issues.push(`Forbidden metadata tags present: ${leakedTags.join(", ")}`);
  }

  return {
    ok: issues.length === 0,
    issues,
    bytes: size,
    durationSec: Math.round(durationSec * 1000) / 1000,
    video: video
      ? { codec: video.codec_name, width: Number(video.width), height: Number(video.height), pix_fmt: video.pix_fmt, r_frame_rate: video.r_frame_rate }
      : null,
    audio: audio
      ? { codec: audio.codec_name, sample_rate: Number(audio.sample_rate), channels: Number(audio.channels) }
      : null,
    formatTags,
    leakedTags,
  };
}

/**
 * Сквозной рендер видео по JSON-шаблону.
 */
export async function renderVideoTemplate({
  template: rawTemplate,
  inputs,
  outputPath,
  workDir,
  seed,
  workers = 1,
}) {
  const validated = validateTemplate(rawTemplate);
  if (!validated.ok) {
    throw new Error(`Invalid video template: ${JSON.stringify(validated.errors)}`);
  }
  const template = validated.template;
  if (!inputs?.avatarVideoPath) throw new Error("inputs.avatarVideoPath is required");
  const voicePath = inputs.voicePath || inputs.avatarVideoPath;
  // Разделение ttsText (может содержать ударения для TTS) и captionText (чистый текст без ударений для субтитров/alignment)
  const ttsText = String(inputs.ttsText ?? inputs.scriptText ?? "");
  const captionText = String(inputs.captionText ?? inputs.scriptText ?? ttsText);

  await mkdir(workDir, { recursive: true });
  const started = Date.now();

  // 1. Пословное выравнивание утверждённого текста по голосу
  const alignment = await alignScriptToAudio({
    audioPath: voicePath,
    scriptText: captionText,
    language: inputs.language ?? "ru",
    workDir,
  });

  // 2. Позиция субтитров с обходом лица и Instagram safe zones
  const facePlacement = await computeFaceSafeCaptionY(inputs.avatarVideoPath, template, workDir);

  // 3. Расчёт таймлайна под фактический голос клиента
  const timeline = resolveTemplateTimeline(template, {
    words: alignment.words,
    voiceDurationSec: alignment.durationSec,
    slotValues: inputs.slotValues ?? {},
  });

  // 4. Рендер слоя графики и выезжающих титров с альфой через HyperFrames (Apache-2.0)
  const hyperframes = await renderHyperframesOverlay({
    template,
    timeline,
    captionY: facePlacement.captionY,
    workDir,
    format: "webm",
    workers,
  });

  // 5. Уникализация + композитинг в FFmpeg + очистка метаданных
  const uniq = buildUniquificationParams(template.uniquification, seed);
  const { w, h, fps } = template.canvas;
  const durationSec = timeline.durationSec;
  const firstScenePunch = Math.max(1, Math.min(1.25, timeline.scenes[0]?.punch_in ?? 1));
  const scaledW = Math.round(w * firstScenePunch);
  const scaledH = Math.round(h * firstScenePunch);

  const baseVideoFilters = [
    `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase`,
    `crop=${w}:${h}`,
    `fps=${fps}`,
    "setsar=1",
  ];
  if (uniq.enabled) {
    baseVideoFilters.push(`eq=brightness=${uniq.brightness}:contrast=${uniq.contrast}:saturation=${uniq.saturation}`);
    if (uniq.noiseStrength > 0) {
      baseVideoFilters.push(`noise=alls=${uniq.noiseStrength}:allf=t`);
    }
  }
  baseVideoFilters.push("format=yuva420p");

  const ffmpegArgs = [
    "-y",
    "-hide_banner",
    "-stream_loop", "-1",
    "-i", inputs.avatarVideoPath,
    "-c:v", "libvpx-vp9",
    "-i", hyperframes.overlayPath,
    "-i", voicePath,
  ];

  const hasMusic = Boolean(inputs.musicPath);
  if (hasMusic) {
    ffmpegArgs.push("-stream_loop", "-1", "-i", inputs.musicPath);
  }

  const filterParts = [
    `[0:v]${baseVideoFilters.join(",")}[bg]`,
    `[1:v]fps=${fps},format=yuva420p[ov]`,
    `[bg][ov]overlay=0:0:shortest=0,format=yuv420p[vout]`,
  ];

  const lufs = Number(template.audio.loudness_lufs ?? -14);
  const voiceTempoChain = uniq.enabled && uniq.audioTempo !== 1 ? `atempo=${uniq.audioTempo},` : "";

  if (hasMusic) {
    const musicGainDb = Number(template.audio.music_gain_db ?? -22);
    if (template.audio.duck_under_voice) {
      filterParts.push(
        `[2:a]${voiceTempoChain}aresample=48000,asplit=2[vsc][vmix]`,
        `[3:a]aresample=48000,volume=${musicGainDb}dB[mlow]`,
        `[mlow][vsc]sidechaincompress=threshold=0.04:ratio=6:attack=25:release=250[mduck]`,
        `[vmix][mduck]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=${lufs}:TP=-1.5:LRA=11[aout]`,
      );
    } else {
      filterParts.push(
        `[2:a]${voiceTempoChain}aresample=48000[vmix]`,
        `[3:a]aresample=48000,volume=${musicGainDb}dB[mlow]`,
        `[vmix][mlow]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=${lufs}:TP=-1.5:LRA=11[aout]`,
      );
    }
  } else {
    filterParts.push(
      `[2:a]${voiceTempoChain}aresample=48000,loudnorm=I=${lufs}:TP=-1.5:LRA=11[aout]`,
    );
  }

  ffmpegArgs.push(
    "-filter_complex", filterParts.join(";"),
    "-map", "[vout]",
    "-map", "[aout]",
    "-t", String(durationSec),
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", String(uniq.crf),
    "-pix_fmt", "yuv420p",
    "-r", String(fps),
    "-c:a", "aac",
    "-b:a", "192k",
    "-ar", "48000",
    "-ac", "2",
    "-movflags", "+faststart",
    ...(uniq.stripMetadata ? [...CLEAN_METADATA_ARGS, "-map_chapters", "-1", "-metadata:s:v", "encoder=", "-metadata:s:a", "encoder="] : []),
    outputPath,
  );

  await execute("ffmpeg", ffmpegArgs, { timeout: 10 * 60_000, maxBuffer: 16 * 1024 * 1024 });

  // 6. Post-render QA проверка через ffprobe
  const qa = await verifyRenderedMp4(outputPath, {
    expectedWidth: w,
    expectedHeight: h,
    minDurationSec: Math.min(0.5, durationSec * 0.5),
  });

  if (!qa.ok) {
    throw new Error(`Post-render QA failed: ${qa.issues.join("; ")}`);
  }

  return {
    outputPath,
    templateId: template.template_id,
    durationSec,
    totalMs: Date.now() - started,
    textChannels: { hasSeparateTtsText: Boolean(inputs.ttsText), captionTextLength: captionText.length },
    alignment: {
      timing_source: alignment.timing_source,
      wordCount: alignment.words.length,
      groupCount: timeline.captionGroups.length,
    },
    facePlacement,
    hyperframes: {
      version: hyperframes.version,
      renderMs: hyperframes.renderMs,
      frames: hyperframes.frames,
    },
    uniquification: uniq,
    qa,
  };
}
