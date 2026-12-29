/**
 * Сквозной 1-клик рендер видео-шаблона:
 * JSON-шаблон + аватар + голос + утверждённый текст ->
 * 0. Опциональное вырезание пауз > minSilenceSec (silencedetect + jump-cut видео и аудио)
 * 1. Выравнивание слов (WhisperX / FFmpeg fallback)
 * 2. Детекция лица для безопасной позиции субтитров ниже подбородка (face-detect.mjs)
 * 3. Рендер слоя анимации/титров с альфа-каналом через HyperFrames (Apache-2.0)
 * 4. Многосценный композитинг в FFmpeg (зум/пан и источник по сценам, переходы hard_cut/dissolve/wipe/flash/blur_flash)
 *    + микс голоса, фонового бита/музыки с дакингом и процедурных SFX (-14 LUFS) + уникализация + clean-metadata.mjs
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
import { renderHyperframesOverlay, resolveHyperframesBin } from "./template-hyperframes.mjs";
import { writeAssOverlay } from "./template-ass.mjs";
import { assembleScenes, probeMedia } from "./template-assemble.mjs";
import { resolveTemplateTimeline, validateTemplate } from "./template-schema.mjs";

const execute = promisify(execFile);

const FORBIDDEN_METADATA_KEYS = [
  "encoder",
  "comment",
  "title",
  "software",
  "artist",
  "copyright",
  "location",
  "com.apple.quicktime.software",
];

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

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

/** Определяет длительность медиафайла через ffprobe. */
async function probeDurationSec(mediaPath) {
  try {
    const { stdout } = await execute(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", mediaPath],
      { timeout: 15_000 },
    );
    const val = Number.parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

/** Парсит интервалы тишины из stderr фильтра ffmpeg silencedetect. */
export function parseSilencedetectOutput(stderr, totalDurationSec = 0) {
  const silences = [];
  let currentStart = null;
  for (const line of String(stderr ?? "").split(/\r?\n/)) {
    const startMatch = line.match(/silence_start:\s*([0-9.+-]+)/);
    if (startMatch) {
      const s = Number.parseFloat(startMatch[1]);
      if (Number.isFinite(s)) currentStart = Math.max(0, s);
      continue;
    }
    const endMatch = line.match(/silence_end:\s*([0-9.+-]+)/);
    if (endMatch) {
      const e = Number.parseFloat(endMatch[1]);
      if (Number.isFinite(e) && currentStart !== null && e > currentStart) {
        silences.push({ start: round3(currentStart), end: round3(e) });
      }
      currentStart = null;
    }
  }
  if (currentStart !== null && totalDurationSec > currentStart) {
    silences.push({ start: round3(currentStart), end: round3(totalDurationSec) });
  }
  return silences;
}

/** Вычисляет речевые сегменты, которые нужно оставить после вырезания пауз. */
export function computeKeepSegments(totalDurationSec, silences, { padSec = 0.04, minKeepSec = 0.08 } = {}) {
  if (!Number.isFinite(totalDurationSec) || totalDurationSec <= 0) return [];
  if (!Array.isArray(silences) || silences.length === 0) {
    return [{ start: 0, end: round3(totalDurationSec) }];
  }

  const sorted = [...silences]
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    .sort((a, b) => a.start - b.start);

  const rawKeep = [];
  let cursor = 0;
  for (const sil of sorted) {
    const segStart = Math.max(0, cursor - (cursor > 0 ? padSec : 0));
    const segEnd = Math.min(totalDurationSec, sil.start + padSec);
    if (segEnd - segStart >= minKeepSec) {
      rawKeep.push({ start: round3(segStart), end: round3(segEnd) });
    }
    cursor = Math.max(cursor, sil.end);
  }
  if (cursor < totalDurationSec) {
    const segStart = Math.max(0, cursor - (cursor > 0 ? padSec : 0));
    const segEnd = round3(totalDurationSec);
    if (segEnd - segStart >= minKeepSec) {
      rawKeep.push({ start: round3(segStart), end: segEnd });
    }
  }

  // Сливаем пересекающиеся или вплотную прилегающие сегменты
  const merged = [];
  for (const seg of rawKeep) {
    const prev = merged[merged.length - 1];
    if (prev && seg.start <= prev.end + 0.02) {
      prev.end = round3(Math.max(prev.end, seg.end));
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

/** Пересчитывает таймкод из исходного ролика в таймкод после вырезания пауз. */
export function remapTimeAfterTrim(timeSec, keepSegments) {
  if (!Array.isArray(keepSegments) || keepSegments.length === 0) return round3(Math.max(0, timeSec));
  let acc = 0;
  for (const seg of keepSegments) {
    if (timeSec <= seg.start) return round3(acc);
    if (timeSec <= seg.end) return round3(acc + (timeSec - seg.start));
    acc += seg.end - seg.start;
  }
  return round3(acc);
}

/** Детектирует паузы > minSilenceSec и делает аккуратный jump-cut видео и аудио. */
export async function trimSilencesFromMedia({ avatarVideoPath, voicePath, config, workDir }) {
  const minSilenceSec = Math.max(0.08, Number(config?.minSilenceSec ?? 0.22));
  const noiseDb = Math.max(-60, Math.min(-10, Number(config?.noiseDb ?? -32)));
  const padSec = Math.max(0, Math.min(0.15, Number(config?.padSec ?? 0.04)));

  const originalDurationSec = await probeDurationSec(voicePath);
  if (originalDurationSec < 1.0) {
    return {
      trimmed: false,
      avatarVideoPath,
      voicePath,
      keepSegments: [],
      originalDurationSec,
      trimmedDurationSec: originalDurationSec,
      removedSec: 0,
    };
  }

  const { stderr } = await execute(
    "ffmpeg",
    [
      "-hide_banner",
      "-i", voicePath,
      "-af", `silencedetect=noise=${noiseDb}dB:d=${minSilenceSec}`,
      "-f", "null",
      "-",
    ],
    { timeout: 60_000, maxBuffer: 8 * 1024 * 1024 },
  );

  const silences = parseSilencedetectOutput(stderr, originalDurationSec);
  const keepSegments = computeKeepSegments(originalDurationSec, silences, { padSec });
  const trimmedDurationSec = round3(keepSegments.reduce((sum, s) => sum + (s.end - s.start), 0));
  const removedSec = round3(Math.max(0, originalDurationSec - trimmedDurationSec));

  if (keepSegments.length === 0 || trimmedDurationSec < 0.5 || removedSec < 0.1) {
    return {
      trimmed: false,
      avatarVideoPath,
      voicePath,
      keepSegments,
      originalDurationSec,
      trimmedDurationSec: originalDurationSec,
      removedSec: 0,
    };
  }

  // Ограничиваем число склеек на случай длинного ролика
  const segs = keepSegments.slice(0, 60);
  const trimmedVoicePath = join(workDir, "voice-trimmed.wav");
  const trimmedVideoPath = join(workDir, "avatar-trimmed.mp4");

  const audioFilter = [
    ...segs.map((s, i) => `[0:a]atrim=start=${s.start}:end=${s.end},asetpts=PTS-STARTPTS[a${i}]`),
    `${segs.map((_, i) => `[a${i}]`).join("")}concat=n=${segs.length}:v=0:a=1[aout]`,
  ].join(";");

  await execute(
    "ffmpeg",
    [
      "-y", "-hide_banner",
      "-i", voicePath,
      "-filter_complex", audioFilter,
      "-map", "[aout]",
      "-ar", "48000",
      "-ac", "2",
      trimmedVoicePath,
    ],
    { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 },
  );

  const videoFilter = [
    ...segs.map((s, i) => `[0:v]trim=start=${s.start}:end=${s.end},setpts=PTS-STARTPTS[v${i}]`),
    `${segs.map((_, i) => `[v${i}]`).join("")}concat=n=${segs.length}:v=1:a=0[vout]`,
  ].join(";");

  await execute(
    "ffmpeg",
    [
      "-y", "-hide_banner",
      "-stream_loop", "-1",
      "-i", avatarVideoPath,
      "-filter_complex", videoFilter,
      "-map", "[vout]",
      "-c:v", "libx264",
      "-preset", "ultrafast",
      "-crf", "16",
      "-pix_fmt", "yuv420p",
      "-an",
      trimmedVideoPath,
    ],
    { timeout: 180_000, maxBuffer: 8 * 1024 * 1024 },
  );

  return {
    trimmed: true,
    avatarVideoPath: trimmedVideoPath,
    voicePath: trimmedVoicePath,
    keepSegments: segs,
    originalDurationSec: round3(originalDurationSec),
    trimmedDurationSec: round3(segs.reduce((sum, s) => sum + (s.end - s.start), 0)),
    removedSec,
  };
}

/** Классифицирует тип звукового эффекта по его идентификатору в шаблоне. */
export function classifySfxKind(id) {
  const s = String(id ?? "").toLowerCase();
  if (s.includes("whoosh") || s.includes("swish") || s.includes("sweep") || s.includes("slide")) return "whoosh";
  if (s.includes("hit") || s.includes("boom") || s.includes("thud") || s.includes("impact") || s.includes("cut_")) return "hit";
  if (s.includes("ding") || s.includes("chime") || s.includes("bell") || s.includes("notify")) return "ding";
  return "pop";
}

/** Возвращает автономный FFmpeg-источник для процедурного SFX без внешних файлов. */
export function buildSfxFilterExpression(kind) {
  if (kind === "whoosh") {
    return "anoisesrc=c=pink:d=0.22:r=48000,bandpass=f=900:w=1200,afade=t=in:st=0:d=0.07,afade=t=out:st=0.09:d=0.13";
  }
  if (kind === "hit") {
    return "aevalsrc='(0.7*sin(2*PI*(150-95*t/0.14)*t)+0.3*sin(2*PI*320*t))*exp(-18*t)':s=48000:d=0.14";
  }
  if (kind === "ding") {
    return "aevalsrc='(0.65*sin(2*PI*1320*t)+0.35*sin(2*PI*1980*t))*exp(-8*t)':s=48000:d=0.28";
  }
  // pop (default)
  return "aevalsrc='sin(2*PI*(620-380*t/0.09)*t)*exp(-28*t)':s=48000:d=0.09";
}

/** Строит автономный процедурный фоновый бит заданного BPM для микса под речь. */
export function buildBackgroundBeatFilter({ bpm = 120, gainDb = -18, durationSec = 10, style = "soft_pulse" } = {}) {
  const safeBpm = Math.max(60, Math.min(200, Number(bpm) || 120));
  const beatPeriod = round3(60 / safeBpm);
  const halfBeat = round3(beatPeriod / 2);
  const safeDur = round3(Math.max(1, durationSec + 0.5));
  const safeGain = Math.max(-40, Math.min(0, Number(gainDb ?? -18)));

  // Чистый мягкий ритм: саб-кик на каждую долю + лёгкий импульс на полудолю + мягкая тёплая подложка, lowpass 2200 Гц
  const kickExpr = `0.55*sin(2*PI*58*mod(t\,${beatPeriod}))*exp(-22*mod(t\,${beatPeriod}))`;
  const hatFreq = style === "electronic" ? 440 : style === "lo_fi" ? 260 : 330;
  const pulseExpr = `0.18*sin(2*PI*${hatFreq}*mod(t+${halfBeat}\,${beatPeriod}))*exp(-34*mod(t+${halfBeat}\,${beatPeriod}))`;
  const padExpr = `0.12*sin(2*PI*110*t)+0.08*sin(2*PI*165*t)`;
  return `aevalsrc='${kickExpr}+${pulseExpr}+${padExpr}':s=48000:d=${safeDur},lowpass=f=2200,aformat=sample_rates=48000:channel_layouts=stereo,volume=${safeGain}dB`;
}

/** Маппит тип перехода шаблона в имя FFmpeg xfade (или null для жёсткой склейки). */
export function mapTransitionToXfade(type) {
  switch (type) {
    case "dissolve":
      return "dissolve";
    case "wipe":
      return "wipeleft";
    case "flash":
      return "fadewhite";
    case "blur_flash":
      return "hblur";
    default:
      return null;
  }
}

/**
 * Строит многосценный видео-граф FFmpeg:
 * - индивидуальный punch_in / pan_x / pan_y на каждую сцену (до 1.5x)
 * - переключение источника по сценам (scene.source -> extraSources[source] || avatarVideoPath)
 * - переходы между сценами (hard_cut, dissolve, wipe, flash, blur_flash)
 * Возвращает список видео-входов и фрагменты filter_complex, выдающие поток [bg].
 */
export function buildMultiSceneVideoPlan({
  scenes,
  avatarVideoPath,
  sceneSources = {},
  sourceDurations = {},
  w,
  h,
  fps,
  durationSec,
  uniq,
}) {
  const safeScenes = Array.isArray(scenes) && scenes.length > 0
    ? scenes
    : [{ id: "main", start: 0, end: durationSec, source: "avatar_video", punch_in: 1, pan_x: 0, pan_y: 0, transition_out: "hard_cut", transition_frames: 0 }];

  const uniqFilters = [];
  if (uniq?.enabled) {
    uniqFilters.push(`eq=brightness=${uniq.brightness}:contrast=${uniq.contrast}:saturation=${uniq.saturation}`);
    if (uniq.noiseStrength > 0) {
      uniqFilters.push(`noise=alls=${uniq.noiseStrength}:allf=t`);
    }
  }

  // Быстрый путь для 1 сцены
  if (safeScenes.length === 1) {
    const s = safeScenes[0];
    const srcPath = (s.source && sceneSources[s.source]) || avatarVideoPath;
    const punchIn = Math.max(1, Math.min(1.5, Number(s.punch_in ?? 1)));
    const panX = Math.max(-0.2, Math.min(0.2, Number(s.pan_x ?? 0)));
    const panY = Math.max(-0.2, Math.min(0.2, Number(s.pan_y ?? 0)));
    const scaledW = Math.ceil((w * punchIn) / 2) * 2;
    const scaledH = Math.ceil((h * punchIn) / 2) * 2;
    const maxDx = Math.max(0, scaledW - w);
    const maxDy = Math.max(0, scaledH - h);
    const cropX = Math.max(0, Math.min(maxDx, Math.round(maxDx / 2 + panX * maxDx)));
    const cropY = Math.max(0, Math.min(maxDy, Math.round(maxDy / 2 + panY * maxDy)));

    const chain = [
      `scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase`,
      `crop=${w}:${h}:${cropX}:${cropY}`,
      `fps=${fps}`,
      "setsar=1",
      ...uniqFilters,
      "format=yuva420p",
    ].join(",");

    return {
      videoInputs: [{ path: srcPath, args: ["-stream_loop", "-1", "-i", srcPath] }],
      filterParts: [`[0:v]${chain}[bg]`],
      sceneCount: 1,
      transitionsUsed: [],
      sourcesUsed: [s.source || "avatar_video"],
    };
  }

  // Нормализуем длительности сцен и параметры переходов
  const segDurs = safeScenes.map((s, idx) => {
    const nextStart = idx < safeScenes.length - 1 ? Number(safeScenes[idx + 1].start) : durationSec;
    const start = Math.max(0, Number(s.start ?? 0));
    const end = idx === safeScenes.length - 1
      ? Math.max(start + 0.1, durationSec)
      : Math.max(start + 0.1, Math.min(durationSec, Math.max(Number(s.end ?? nextStart), nextStart)));
    return round3(Math.max(0.15, end - start));
  });

  const transitions = safeScenes.slice(0, -1).map((s, idx) => {
    const xfadeName = mapTransitionToXfade(s.transition_out);
    if (!xfadeName) return { xfade: null, dur: 0 };
    const defaultDur = s.transition_out === "flash" || s.transition_out === "blur_flash" ? 0.16 : 0.24;
    const rawDur = s.transition_frames > 0 ? s.transition_frames / fps : defaultDur;
    const maxAllowed = Math.min(0.35, segDurs[idx] * 0.35, segDurs[idx + 1] * 0.35);
    const dur = round3(Math.min(rawDur, maxAllowed));
    return dur >= 0.05 ? { xfade: xfadeName, dur } : { xfade: null, dur: 0 };
  });

  const videoInputs = [];
  const filterParts = [];
  const sourcesUsed = new Set();

  for (let i = 0; i < safeScenes.length; i += 1) {
    const s = safeScenes[i];
    const sourceKey = s.source || "avatar_video";
    const srcPath = sceneSources[sourceKey] || avatarVideoPath;
    sourcesUsed.add(sourceKey);

    const punchIn = Math.max(1, Math.min(1.5, Number(s.punch_in ?? 1)));
    const panX = Math.max(-0.2, Math.min(0.2, Number(s.pan_x ?? 0)));
    const panY = Math.max(-0.2, Math.min(0.2, Number(s.pan_y ?? 0)));
    const scaledW = Math.ceil((w * punchIn) / 2) * 2;
    const scaledH = Math.ceil((h * punchIn) / 2) * 2;
    const maxDx = Math.max(0, scaledW - w);
    const maxDy = Math.max(0, scaledH - h);
    const cropX = Math.max(0, Math.min(maxDx, Math.round(maxDx / 2 + panX * maxDx)));
    const cropY = Math.max(0, Math.min(maxDy, Math.round(maxDy / 2 + panY * maxDy)));

    // Если после этой сцены идёт xfade, продлеваем trim на длительность перехода, чтобы общая длина не сжималась
    const nextTrDur = i < transitions.length ? transitions[i].dur : 0;
    const trimDur = round3(segDurs[i] + nextTrDur);
    const srcDur = Number(sourceDurations[srcPath] ?? 0);
    const seekSec = srcDur > 0.5 ? round3(Math.max(0, Number(s.start ?? 0)) % srcDur) : 0;

    const inputArgs = ["-stream_loop", "-1"];
    if (seekSec > 0.05 && seekSec + trimDur < srcDur) {
      inputArgs.push("-ss", String(seekSec));
    }
    inputArgs.push("-i", srcPath);
    videoInputs.push({ path: srcPath, args: inputArgs });

    const trimFilter = seekSec > 0.05 && seekSec + trimDur < srcDur
      ? `trim=start=0:duration=${trimDur}`
      : `trim=start=${round3(seekSec)}:duration=${trimDur}`;

    filterParts.push(
      `[${i}:v]${trimFilter},setpts=PTS-STARTPTS,scale=${scaledW}:${scaledH}:force_original_aspect_ratio=increase,crop=${w}:${h}:${cropX}:${cropY},fps=${fps},settb=1/${fps},setsar=1,format=yuv420p[sc${i}]`,
    );
  }

  // Последовательно соединяем сцены через xfade или concat
  let currentLabel = "sc0";
  let accDur = segDurs[0] + (transitions[0]?.dur ?? 0);
  const transitionsUsed = [];

  for (let i = 1; i < safeScenes.length; i += 1) {
    const tr = transitions[i - 1];
    const nextLabel = i === safeScenes.length - 1 ? "bg_assembled" : `mix${i}`;
    const curSegLen = segDurs[i] + (i < transitions.length ? transitions[i].dur : 0);

    if (tr.xfade && tr.dur >= 0.05) {
      const offset = round3(Math.max(0.05, accDur - tr.dur));
      filterParts.push(
        `[${currentLabel}][sc${i}]xfade=transition=${tr.xfade}:duration=${tr.dur}:offset=${offset},settb=1/${fps},format=yuv420p[${nextLabel}]`,
      );
      accDur = round3(offset + curSegLen);
      transitionsUsed.push(tr.xfade);
    } else {
      filterParts.push(
        `[${currentLabel}][sc${i}]concat=n=2:v=1:a=0,settb=1/${fps},format=yuv420p[${nextLabel}]`,
      );
      accDur = round3(accDur + curSegLen);
      transitionsUsed.push("hard_cut");
    }
    currentLabel = nextLabel;
  }

  const postChain = [...uniqFilters, "format=yuva420p"].join(",");
  filterParts.push(`[bg_assembled]${postChain}[bg]`);

  return {
    videoInputs,
    filterParts,
    sceneCount: safeScenes.length,
    transitionsUsed,
    sourcesUsed: [...sourcesUsed],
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
    durationSec: round3(durationSec),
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
  const assembly = Array.isArray(inputs?.assembly) && inputs.assembly.length ? inputs.assembly : null;
  if (!inputs?.avatarVideoPath && !assembly) throw new Error("inputs.avatarVideoPath is required");

  await mkdir(workDir, { recursive: true });
  const started = Date.now();

  let activeAvatarPath = inputs.avatarVideoPath;
  let activeVoicePath = inputs.voicePath || inputs.avatarVideoPath;
  if (assembly) {
    if (!activeVoicePath) throw new Error("voice is required for scene assembly");
    const voiceInfo = await probeMedia(activeVoicePath);
    if (!voiceInfo.hasAudio || voiceInfo.duration <= 0) throw new Error("assembly voice has no audio");
    activeAvatarPath = await assembleScenes({
      segments: assembly,
      durationSec: Math.max(voiceInfo.duration, Number(template.duration.min_s ?? 0)),
      w: template.canvas.w,
      h: template.canvas.h,
      fps: template.canvas.fps,
      workDir: join(workDir, "assembly"),
    });
  }
  // Разделение ttsText (может содержать ударения для TTS) и captionText (чистый текст без ударений для субтитров/alignment)
  const ttsText = String(inputs.ttsText ?? inputs.scriptText ?? "");
  const captionText = String(inputs.captionText ?? inputs.scriptText ?? ttsText);

  // 0. Опциональное вырезание пауз > minSilenceSec (напр. 0.22 с для walk_talk_3d_bold_v2)
  let silenceTrim = { trimmed: false, removedSec: 0, keepSegments: [] };
  if (template.audio?.trimSilences?.enabled) {
    silenceTrim = await trimSilencesFromMedia({
      avatarVideoPath: activeAvatarPath,
      voicePath: activeVoicePath,
      config: template.audio.trimSilences,
      workDir,
    });
    activeAvatarPath = silenceTrim.avatarVideoPath;
    activeVoicePath = silenceTrim.voicePath;
  }

  // 1. Пословное выравнивание утверждённого текста по голосу
  const alignment = await alignScriptToAudio({
    audioPath: activeVoicePath,
    scriptText: captionText,
    language: inputs.language ?? "ru",
    workDir,
  });

  // 2. Позиция субтитров с обходом лица и Instagram safe zones
  const facePlacement = await computeFaceSafeCaptionY(activeAvatarPath, template, workDir);

  // 3. Расчёт таймлайна под фактический голос клиента
  const timeline = resolveTemplateTimeline(template, {
    words: alignment.words,
    voiceDurationSec: alignment.durationSec,
    slotValues: inputs.slotValues ?? {},
  });

  // 4. Рендер слоя графики и выезжающих титров с альфой через HyperFrames (Apache-2.0)
  const useAss = inputs.overlayEngine === "ass" || !(await resolveHyperframesBin()).available;
  const assPath = useAss ? await writeAssOverlay({ template, timeline, captionY: facePlacement.captionY, workDir }) : null;
  const hyperframes = useAss
    ? { overlayPath: assPath, version: "ass", renderMs: 0, frames: 0 }
    : await renderHyperframesOverlay({
        template,
        timeline,
        captionY: facePlacement.captionY,
        workDir,
        format: "webm",
        workers,
      });

  // 5. Уникализация + многосценный композитинг в FFmpeg + SFX + фоновый бит + очистка метаданных
  const uniq = buildUniquificationParams(template.uniquification, seed);
  const { w, h, fps } = template.canvas;
  const durationSec = timeline.durationSec;

  const sceneSources = inputs.sceneSources && typeof inputs.sceneSources === "object" ? inputs.sceneSources : {};
  const uniquePaths = [...new Set([activeAvatarPath, ...Object.values(sceneSources).filter(Boolean)])];
  const sourceDurations = {};
  for (const p of uniquePaths) {
    sourceDurations[p] = await probeDurationSec(p);
  }

  const videoPlan = buildMultiSceneVideoPlan({
    scenes: timeline.scenes,
    avatarVideoPath: activeAvatarPath,
    sceneSources,
    sourceDurations,
    w,
    h,
    fps,
    durationSec,
    uniq,
  });

  const ffmpegArgs = ["-y", "-hide_banner"];
  for (const vin of videoPlan.videoInputs) {
    ffmpegArgs.push(...vin.args);
  }

  const overlayInputIdx = videoPlan.videoInputs.length;
  if (!useAss) ffmpegArgs.push("-c:v", "libvpx-vp9", "-i", hyperframes.overlayPath);

  const voiceInputIdx = useAss ? overlayInputIdx : overlayInputIdx + 1;
  ffmpegArgs.push("-i", activeVoicePath);

  const hasMusicFile = Boolean(inputs.musicPath);
  const hasProceduralBeat = !hasMusicFile && Boolean(template.audio?.backgroundBeat?.enabled);
  let musicInputIdx = -1;
  if (hasMusicFile) {
    musicInputIdx = voiceInputIdx + 1;
    ffmpegArgs.push("-stream_loop", "-1", "-i", inputs.musicPath);
  }

  const filterParts = [
    ...videoPlan.filterParts,
    ...(useAss
      ? [`[bg]format=yuv420p,ass='${assPath.replace(/[:'\\]/g, "\\$&")}'[vout]`]
      : [`[${overlayInputIdx}:v]fps=${fps},format=yuva420p[ov]`, `[bg][ov]overlay=0:0:shortest=0,format=yuv420p[vout]`]),
  ];

  // Аудио-граф: голос + опциональная музыка/процедурный бит с дакингом + опциональные SFX
  const lufs = Number(template.audio.loudness_lufs ?? -14);
  const voiceTempoChain = uniq.enabled && uniq.audioTempo !== 1 ? `atempo=${uniq.audioTempo},` : "";
  const hasBackgroundAudio = hasMusicFile || hasProceduralBeat;
  const sfxList = Array.isArray(timeline.sfx) ? timeline.sfx.slice(0, 30) : [];

  const mixInputs = [];
  if (hasBackgroundAudio && template.audio.duck_under_voice) {
    filterParts.push(`[${voiceInputIdx}:a]${voiceTempoChain}aresample=48000,aformat=channel_layouts=stereo,asplit=2[vsc][vmix]`);
  } else {
    filterParts.push(`[${voiceInputIdx}:a]${voiceTempoChain}aresample=48000,aformat=channel_layouts=stereo[vmix]`);
  }
  mixInputs.push("[vmix]");

  if (hasBackgroundAudio) {
    if (hasMusicFile) {
      const musicGainDb = Number(template.audio.music_gain_db ?? -22);
      filterParts.push(`[${musicInputIdx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${musicGainDb}dB[mlow]`);
    } else {
      const beatCfg = template.audio.backgroundBeat;
      const beatExpr = buildBackgroundBeatFilter({
        bpm: beatCfg.bpm ?? 120,
        gainDb: beatCfg.gainDb ?? template.audio.music_gain_db ?? -18,
        durationSec,
        style: beatCfg.style ?? "soft_pulse",
      });
      filterParts.push(`${beatExpr}[mlow]`);
    }

    if (template.audio.duck_under_voice) {
      filterParts.push(`[mlow][vsc]sidechaincompress=threshold=0.04:ratio=6:attack=25:release=250[mduck]`);
      mixInputs.push("[mduck]");
    } else {
      mixInputs.push("[mlow]");
    }
  }

  if (sfxList.length > 0) {
    const sfxLabels = [];
    for (let i = 0; i < sfxList.length; i += 1) {
      const item = sfxList[i];
      const kind = classifySfxKind(item.id);
      const srcExpr = buildSfxFilterExpression(kind);
      const delayMs = Math.max(0, Math.round(Number(item.at_s ?? 0) * 1000));
      const gainDb = Math.max(-40, Math.min(12, Number(item.gain_db ?? -14)));
      filterParts.push(
        `${srcExpr},aformat=sample_rates=48000:channel_layouts=stereo,volume=${gainDb}dB,adelay=${delayMs}|${delayMs}[sfx${i}]`,
      );
      sfxLabels.push(`[sfx${i}]`);
    }
    if (sfxLabels.length === 1) {
      mixInputs.push(sfxLabels[0]);
    } else {
      filterParts.push(`${sfxLabels.join("")}amix=inputs=${sfxLabels.length}:duration=longest:normalize=0[sfxbus]`);
      mixInputs.push("[sfxbus]");
    }
  }

  if (mixInputs.length === 1) {
    filterParts.push(`[vmix]loudnorm=I=${lufs}:TP=-1.5:LRA=11[aout]`);
  } else {
    filterParts.push(
      `${mixInputs.join("")}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,loudnorm=I=${lufs}:TP=-1.5:LRA=11[aout]`,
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
    silenceTrim: {
      trimmed: silenceTrim.trimmed,
      removedSec: silenceTrim.removedSec,
      segmentsCount: silenceTrim.keepSegments.length,
    },
    videoPlan: {
      sceneCount: videoPlan.sceneCount,
      transitionsUsed: videoPlan.transitionsUsed,
      sourcesUsed: videoPlan.sourcesUsed,
    },
    audioFeatures: {
      sfxCount: sfxList.length,
      backgroundBeatBpm: hasProceduralBeat ? (template.audio.backgroundBeat?.bpm ?? 120) : null,
      hasMusicFile,
    },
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
