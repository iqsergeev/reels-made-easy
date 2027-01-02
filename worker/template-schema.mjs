/**
 * Runtime-валидатор и таймлайн-резолвер JSON-шаблона 1-клик монтажа для worker/.
 * Без внешних зависимостей (совместим с минимальным Docker-образом воркера).
 */

export const DEFAULT_UNIQUIFICATION = Object.freeze({
  enabled: true,
  crf_range: [18, 21],
  brightness_jitter: 0.012,
  contrast_jitter: 0.02,
  saturation_jitter: 0.025,
  noise_strength: 2,
  audio_tempo_jitter: 0.004,
  strip_metadata: true,
});

import {
  IG_REELS_SAFE_TOP_PCT,
  IG_REELS_SAFE_BOTTOM_PCT,
  IG_REELS_SAFE_RIGHT_PCT,
} from "./ig-content-sizes.mjs";

const HEX_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const SLUG_RE = /^[a-z0-9][a-z0-9_-]*$/;

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/**
 * Валидирует и нормализует JSON-шаблон 1-клик видео.
 * @param {unknown} raw
 * @returns {{ ok: true, template: object } | { ok: false, errors: { path: string, message: string }[] }}
 */

/** Определяет формат эталонного шаблона Контент-завода (schemaVersion + templateId). */
/**
 * Безопасная зона Reels не меньше новой: 250 px сверху, 420 px снизу, 140 px справа.
 * Более строгие значения шаблона сохраняем.
 */
export function tightenSafeZone(zone) {
  const r2 = (n) => Math.round(n * 100) / 100;
  return {
    ...zone,
    top_pct: r2(Math.max(Number(zone.top_pct) || 0, IG_REELS_SAFE_TOP_PCT)),
    bottom_pct: r2(Math.max(Number(zone.bottom_pct) || 0, IG_REELS_SAFE_BOTTOM_PCT)),
    right_pct: r2(Math.max(Number(zone.right_pct) || 0, IG_REELS_SAFE_RIGHT_PCT)),
  };
}

export function isContentFactoryTemplate(raw) {
  return isObject(raw) && typeof raw.templateId === "string" && typeof raw.schemaVersion === "string";
}

/** Конвертирует эталонный JSON-шаблон Контент-завода (Walk & Talk 3D Bold и др.) в канонический VideoTemplate. */
export function convertContentFactoryTemplate(raw) {
  const canvasRaw = isObject(raw.canvas) ? raw.canvas : {};
  const masterRes = isObject(canvasRaw.masterResolution) ? canvasRaw.masterResolution : {};
  const safeZones = isObject(canvasRaw.safeZonesPercent) ? canvasRaw.safeZonesPercent : {};
  const w = Number(masterRes.width ?? 1080);
  const h = Number(masterRes.height ?? 1920);
  const fps = Number(canvasRaw.fps ?? 30);

  const refRaw = isObject(raw.referenceSource) ? raw.referenceSource : {};
  const refDur = Number(refRaw.durationSec ?? 30);

  const palette = isObject(raw.palette) ? raw.palette : {};
  const regText = isObject(palette.regularText) ? palette.regularText : {};
  const accents = isObject(palette.accents) ? palette.accents : {};
  const firstAccent = Object.values(accents).find((a) => isObject(a)) ?? {};

  const typo = isObject(raw.typography) ? raw.typography : {};
  const regWord = isObject(typo.regularWord) ? typo.regularWord : {};
  const popIn = isObject(regWord.popIn) ? regWord.popIn : {};
  const textTransform = String(typo.textTransform ?? "none");
  const fontCase = textTransform === "uppercase" ? "upper" : textTransform === "lowercase" ? "lower" : "none";
  const fontSizePx = Math.max(36, Math.min(140, Math.round((Number(regWord.fontSizePercentOfWidth ?? 8.0) / 100) * w)));

  const cam = isObject(raw.cameraAndRhythm) ? raw.cameraAndRhythm : {};
  const punch = isObject(cam.punchInOnLongTakes) ? cam.punchInOnLongTakes : {};
  const zoomLevels = Array.isArray(punch.zoomLevels) ? punch.zoomLevels.map(Number) : [1.0, 1.08];
  const intervalSec = Number(punch.intervalSec ?? 4.5);

  const scenes = [];
  const totalShots = Math.max(1, Math.round(refDur / Math.max(2, intervalSec)));
  const shotLen = refDur / totalShots;
  for (let i = 0; i < totalShots; i += 1) {
    scenes.push({
      id: i === 0 ? "hook" : `shot-${i + 1}`,
      start: Math.round(i * shotLen * 100) / 100,
      end: Math.round((i + 1) * shotLen * 100) / 100,
      source: "avatar_video",
      camera: { punch_in: zoomLevels[i % zoomLevels.length] || 1.0 },
      transition_out: { type: i === 0 ? "blur_flash" : "hard_cut" },
    });
  }

  const audioRaw = isObject(raw.audio) ? raw.audio : {};
  const norm = isObject(audioRaw.speechNormalization) ? audioRaw.speechNormalization : {};
  const bgMusic = isObject(audioRaw.backgroundMusic) ? audioRaw.backgroundMusic : {};

  const uniqRaw = isObject(raw.uniquification) ? raw.uniquification : {};
  const vis = isObject(uniqRaw.visualMicroPerturbation) ? uniqRaw.visualMicroPerturbation : {};
  const bRange = Array.isArray(vis.brightnessJitterRange) ? vis.brightnessJitterRange.map(Number) : [-0.004, 0.004];
  const cRange = Array.isArray(vis.contrastJitterRange) ? vis.contrastJitterRange.map(Number) : [0.995, 1.005];
  const sRange = Array.isArray(vis.saturationJitterRange) ? vis.saturationJitterRange.map(Number) : [0.994, 1.006];

  return {
    template_id: String(raw.templateId).toLowerCase().replace(/[^a-z0-9_-]/g, "_"),
    version: 1,
    name: typeof raw.name === "string" ? raw.name : String(raw.templateId),
    description: typeof raw.description === "string" ? raw.description : "",
    canvas: { w, h, fps },
    duration: { mode: "follow_voice", min_s: 3, max_s: Math.max(60, Math.ceil(refDur * 2)) },
    slots: {
      avatar_video: { type: "video", required: true },
      voice: { type: "audio", required: false },
      script_text: { type: "text", required: true },
      music: { type: "audio", required: false },
      brand: { logo: null, colors: {}, font: typeof typo.fontFamily === "string" ? typo.fontFamily : null },
    },
    scenes,
    captions: {
      style: "word_pop",
      font: {
        family: typeof typo.fontFamily === "string" ? typo.fontFamily : "Montserrat",
        weight: Number(typo.fontWeight ?? 900),
        size_px: fontSizePx,
        case: fontCase,
      },
      colors: {
        base: typeof regText.fill === "string" && HEX_RE.test(regText.fill) ? regText.fill : "#FFFFFF",
        active: typeof firstAccent.fill === "string" && HEX_RE.test(firstAccent.fill) ? firstAccent.fill : "#1E90FF",
        stroke: typeof firstAccent.outline === "string" && HEX_RE.test(firstAccent.outline) ? firstAccent.outline : "#000000",
        stroke_px: Math.max(2, Number(regWord.strokeWidthPx ?? 4)),
      },
      position: { anchor: "below_chin", y_pct: Number(typo.anchorYPercent ?? 56), avoid_face: true },
      safe_zone: tightenSafeZone({
        top_pct: Number(safeZones.top ?? 12),
        bottom_pct: Number(safeZones.bottom ?? 20),
        right_pct: Number(safeZones.right ?? 14),
        left_pct: Number(safeZones.left ?? 6),
      }),
      grouping: { max_words: Number(typo.maxWordsPerBeat ?? 2), max_chars: 18 },
      animation: { in: "slide_up_pop", in_ms: Number(popIn.durationMs ?? 110), per_word: true, highlight: "active_word" },
      timing_source: "whisperx_alignment_of_script",
    },
    overlays: [],
    audio: {
      music_gain_db: Number(bgMusic.gainRelSpeechDb ?? -24),
      duck_under_voice: true,
      loudness_lufs: Number(norm.targetIntegratedLufs ?? -14),
      sfx: [],
    },
    uniquification: {
      enabled: uniqRaw.mandatory !== false,
      crf_range: [18, 21],
      brightness_jitter: Math.min(0.05, Math.max(Math.abs(bRange[0] ?? 0.004), Math.abs(bRange[1] ?? 0.004))),
      contrast_jitter: Math.min(0.08, Math.max(Math.abs((cRange[0] ?? 0.995) - 1), Math.abs((cRange[1] ?? 1.005) - 1))),
      saturation_jitter: Math.min(0.08, Math.max(Math.abs((sRange[0] ?? 0.994) - 1), Math.abs((sRange[1] ?? 1.006) - 1))),
      noise_strength: Math.max(0, Math.min(8, Number(vis.lumaDitherNoiseAmplitude ?? 1))),
      audio_tempo_jitter: 0.003,
      strip_metadata: uniqRaw.stripAllMetadata !== false,
    },
    qa: { no_caption_on_face: true, music_not_shorter_than_video: true },
  };
}

export function validateTemplate(rawInput) {
  const errors = [];
  if (!isObject(rawInput)) {
    return { ok: false, errors: [{ path: "(root)", message: "Template must be a JSON object" }] };
  }
  const raw = isContentFactoryTemplate(rawInput) ? convertContentFactoryTemplate(rawInput) : rawInput;

  if (typeof raw.template_id !== "string" || !SLUG_RE.test(raw.template_id)) {
    errors.push({ path: "template_id", message: "template_id must be a lowercase slug (a-z, 0-9, -, _)" });
  }

  const canvas = isObject(raw.canvas) ? raw.canvas : {};
  const w = Number(canvas.w ?? 1080);
  const h = Number(canvas.h ?? 1920);
  const fps = Number(canvas.fps ?? 30);
  if (!Number.isInteger(w) || w < 360 || w > 3840) errors.push({ path: "canvas.w", message: "canvas.w must be integer 360..3840" });
  if (!Number.isInteger(h) || h < 360 || h > 3840) errors.push({ path: "canvas.h", message: "canvas.h must be integer 360..3840" });
  if (!Number.isFinite(fps) || fps < 15 || fps > 120) errors.push({ path: "canvas.fps", message: "canvas.fps must be 15..120" });

  const duration = isObject(raw.duration) ? raw.duration : {};
  const durMode = duration.mode ?? "follow_voice";
  if (durMode !== "follow_voice" && durMode !== "fixed") {
    errors.push({ path: "duration.mode", message: "duration.mode must be follow_voice or fixed" });
  }
  const minS = Number(duration.min_s ?? 3);
  const maxS = Number(duration.max_s ?? 60);
  if (!Number.isFinite(minS) || minS < 1) errors.push({ path: "duration.min_s", message: "duration.min_s must be >= 1" });
  if (!Number.isFinite(maxS) || maxS < minS) errors.push({ path: "duration.max_s", message: "duration.max_s must be >= min_s" });

  if (!Array.isArray(raw.scenes) || raw.scenes.length === 0) {
    errors.push({ path: "scenes", message: "scenes must be a non-empty array" });
  } else {
    raw.scenes.forEach((s, idx) => {
      if (!isObject(s) || typeof s.id !== "string" || !s.id) {
        errors.push({ path: `scenes.${idx}.id`, message: "scene.id must be a non-empty string" });
      } else if (typeof s.start !== "number" || typeof s.end !== "number" || s.end < s.start) {
        errors.push({ path: `scenes.${idx}`, message: "scene.end must be >= scene.start" });
      }
    });
  }

  const captions = isObject(raw.captions) ? raw.captions : {};
  const colors = isObject(captions.colors) ? captions.colors : {};
  for (const key of ["base", "active", "stroke"]) {
    if (colors[key] !== undefined && (typeof colors[key] !== "string" || !HEX_RE.test(colors[key]))) {
      errors.push({ path: `captions.colors.${key}`, message: "Expected HEX color #RRGGBB or #RRGGBBAA" });
    }
  }

  const overlays = Array.isArray(raw.overlays) ? raw.overlays : [];
  overlays.forEach((o, idx) => {
    if (!isObject(o) || typeof o.type !== "string") {
      errors.push({ path: `overlays.${idx}.type`, message: "overlay.type is required" });
    } else if (typeof o.start !== "number" || typeof o.end !== "number" || o.end < o.start) {
      errors.push({ path: `overlays.${idx}`, message: "overlay.end must be >= overlay.start" });
    }
  });

  if (errors.length > 0) return { ok: false, errors };

  const uniq = isObject(raw.uniquification) ? raw.uniquification : {};
  const crfRange = Array.isArray(uniq.crf_range) && uniq.crf_range.length === 2
    ? [Number(uniq.crf_range[0]), Number(uniq.crf_range[1])]
    : [...DEFAULT_UNIQUIFICATION.crf_range];

  const normalized = {
    template_id: raw.template_id,
    version: Number.isInteger(raw.version) && raw.version >= 1 ? raw.version : 1,
    name: typeof raw.name === "string" ? raw.name : raw.template_id,
    description: typeof raw.description === "string" ? raw.description : "",
    canvas: { w, h, fps },
    duration: {
      mode: durMode,
      min_s: minS,
      max_s: maxS,
      target_s: typeof duration.target_s === "number" ? duration.target_s : undefined,
    },
    slots: isObject(raw.slots) ? raw.slots : {
      avatar_video: { type: "video", required: true },
      voice: { type: "audio", required: true },
      script_text: { type: "text", required: true },
      music: { type: "audio", required: false },
      brand: { logo: null, colors: {}, font: null },
    },
    scenes: raw.scenes.map((s) => ({
      id: s.id,
      start: s.start,
      end: s.end,
      start_word: typeof s.start_word === "number" ? s.start_word : undefined,
      end_word: typeof s.end_word === "number" ? s.end_word : undefined,
      source: typeof s.source === "string" ? s.source : "avatar_video",
      camera: isObject(s.camera) ? s.camera : {},
      transition_out: isObject(s.transition_out) ? s.transition_out : { type: "hard_cut" },
    })),
    captions: {
      style: captions.style ?? "word_pop",
      font: {
        family: captions.font?.family ?? "Noto Sans",
        weight: Number(captions.font?.weight ?? 800),
        size_px: Number(captions.font?.size_px ?? 80),
        case: captions.font?.case ?? "upper",
      },
      colors: {
        base: colors.base ?? "#FFFFFF",
        active: colors.active ?? "#FFE14D",
        stroke: colors.stroke ?? "#000000",
        stroke_px: Number(colors.stroke_px ?? 6),
        bg: colors.bg,
      },
      position: {
        anchor: captions.position?.anchor ?? "below_chin",
        y_pct: Number(captions.position?.y_pct ?? 68),
        avoid_face: captions.position?.avoid_face !== false,
      },
      safe_zone: tightenSafeZone({
        top_pct: Number(captions.safe_zone?.top_pct ?? 12),
        bottom_pct: Number(captions.safe_zone?.bottom_pct ?? 20),
        right_pct: Number(captions.safe_zone?.right_pct ?? 15),
        left_pct: Number(captions.safe_zone?.left_pct ?? 6),
      }),
      grouping: {
        max_words: Number(captions.grouping?.max_words ?? 3),
        max_chars: Number(captions.grouping?.max_chars ?? 18),
      },
      animation: {
        in: captions.animation?.in ?? "slide_up_pop",
        in_ms: Number(captions.animation?.in_ms ?? 140),
        per_word: captions.animation?.per_word !== false,
        highlight: captions.animation?.highlight ?? "active_word",
      },
      timing_source: captions.timing_source ?? "whisperx_alignment_of_script",
    },
    overlays: overlays.map((o, idx) => ({
      id: o.id ?? `overlay-${idx + 1}`,
      type: o.type,
      text_slot: o.text_slot,
      text: o.text,
      start: o.start,
      end: o.end,
      start_word: typeof o.start_word === "number" ? o.start_word : undefined,
      end_word: typeof o.end_word === "number" ? o.end_word : undefined,
      animation: o.animation ?? "slide_in_left",
      position: {
        x_pct: Number(o.position?.x_pct ?? 8),
        y_pct: Number(o.position?.y_pct ?? 16),
      },
      style: {
        bg_color: o.style?.bg_color ?? "#111111E0",
        text_color: o.style?.text_color ?? "#FFFFFF",
        font_size_px: Number(o.style?.font_size_px ?? 48),
      },
    })),
    audio: {
      music_gain_db: Number(raw.audio?.music_gain_db ?? -22),
      duck_under_voice: raw.audio?.duck_under_voice !== false,
      loudness_lufs: Number(raw.audio?.loudness_lufs ?? -14),
      sfx: Array.isArray(raw.audio?.sfx) ? raw.audio.sfx : [],
      ...(isObject(raw.audio?.trimSilences)
        ? {
            trimSilences: {
              enabled: Boolean(raw.audio.trimSilences.enabled),
              minSilenceSec: Math.max(0.08, Math.min(2, Number(raw.audio.trimSilences.minSilenceSec ?? 0.22))),
              noiseDb: Math.max(-60, Math.min(-10, Number(raw.audio.trimSilences.noiseDb ?? -32))),
              padSec: Math.max(0, Math.min(0.15, Number(raw.audio.trimSilences.padSec ?? 0.04))),
            },
          }
        : {}),
      ...(isObject(raw.audio?.backgroundBeat)
        ? {
            backgroundBeat: {
              enabled: Boolean(raw.audio.backgroundBeat.enabled),
              bpm: Math.max(60, Math.min(200, Number(raw.audio.backgroundBeat.bpm ?? 120))),
              gainDb: Math.max(-40, Math.min(0, Number(raw.audio.backgroundBeat.gainDb ?? -18))),
              style: ["soft_pulse", "lo_fi", "electronic"].includes(raw.audio.backgroundBeat.style)
                ? raw.audio.backgroundBeat.style
                : "soft_pulse",
            },
          }
        : {}),
    },
    uniquification: {
      enabled: uniq.enabled !== false,
      crf_range: crfRange,
      brightness_jitter: Number(uniq.brightness_jitter ?? DEFAULT_UNIQUIFICATION.brightness_jitter),
      contrast_jitter: Number(uniq.contrast_jitter ?? DEFAULT_UNIQUIFICATION.contrast_jitter),
      saturation_jitter: Number(uniq.saturation_jitter ?? DEFAULT_UNIQUIFICATION.saturation_jitter),
      noise_strength: Number(uniq.noise_strength ?? DEFAULT_UNIQUIFICATION.noise_strength),
      audio_tempo_jitter: Number(uniq.audio_tempo_jitter ?? DEFAULT_UNIQUIFICATION.audio_tempo_jitter),
      strip_metadata: uniq.strip_metadata !== false,
    },
    qa: {
      no_caption_on_face: raw.qa?.no_caption_on_face !== false,
      music_not_shorter_than_video: raw.qa?.music_not_shorter_than_video !== false,
    },
  };

  return { ok: true, template: normalized };
}

/** Группирует пословные тайминги в короткие титры с учётом пауз и лимита слов/символов. */
export function groupWordsIntoCaptions(words, grouping = { max_words: 3, max_chars: 18 }) {
  const groups = [];
  const maxWords = Math.max(1, Number(grouping.max_words ?? 3));
  const maxChars = Math.max(4, Number(grouping.max_chars ?? 18));

  let current = [];
  let currentChars = 0;

  const flush = () => {
    if (!current.length) return;
    groups.push({
      index: groups.length,
      start: round3(current[0].start),
      end: round3(current[current.length - 1].end),
      text: current.map((w) => w.word).join(" "),
      words: current,
    });
    current = [];
    currentChars = 0;
  };

  for (const w of words) {
    const clean = String(w.word ?? "").trim();
    if (!clean) continue;
    const nextChars = current.length ? currentChars + 1 + clean.length : clean.length;
    const prev = current[current.length - 1];
    const longPause = prev ? w.start - prev.end > 0.45 : false;
    const prevSentenceEnd = prev ? /[.!?…]$/.test(prev.word) : false;

    if (current.length > 0 && (current.length >= maxWords || nextChars > maxChars || longPause || prevSentenceEnd)) {
      flush();
    }
    current.push({ word: clean, start: round3(w.start), end: round3(w.end) });
    currentChars = current.map((x) => x.word).join(" ").length;
  }
  flush();
  return groups;
}

/** Пересчитывает тайминги сцен, оверлеев и титров шаблона под фактическую длительность голоса и слов клиента. */
export function resolveTemplateTimeline(template, { words = [], voiceDurationSec, slotValues = {} }) {
  const rawVoice = Math.max(0.5, Number(voiceDurationSec) || 0);
  const target = template.duration.mode === "fixed"
    ? (template.duration.target_s ?? template.duration.min_s)
    : Math.min(template.duration.max_s, Math.max(template.duration.min_s, rawVoice));
  const durationSec = round3(Math.max(rawVoice, target));

  const refMaxEnd = Math.max(
    0.1,
    ...template.scenes.map((s) => s.end),
    ...template.overlays.map((o) => o.end),
  );
  const scale = template.duration.mode === "follow_voice" ? durationSec / refMaxEnd : 1;

  const mapTime = (sec, wordIdx, isEnd = false) => {
    if (typeof wordIdx === "number" && words[wordIdx]) {
      return round3(isEnd ? words[wordIdx].end : words[wordIdx].start);
    }
    return round3(Math.min(durationSec, Math.max(0, sec * scale)));
  };

  const scenes = template.scenes.map((s) => {
    const start = mapTime(s.start, s.start_word, false);
    const end = Math.max(start + 0.1, mapTime(s.end, s.end_word, true));
    return {
      id: s.id,
      start,
      end: round3(Math.min(durationSec, end)),
      source: s.source,
      punch_in: Number(s.camera?.punch_in ?? 1),
      pan_x: Number(s.camera?.pan_x ?? 0),
      pan_y: Number(s.camera?.pan_y ?? 0),
      transition_out: s.transition_out?.type ?? "hard_cut",
      transition_frames: Number(s.transition_out?.duration_frames ?? 0),
    };
  });

  const overlays = template.overlays.map((o, idx) => {
    const start = mapTime(o.start, o.start_word, false);
    const end = Math.max(start + 0.2, mapTime(o.end, o.end_word, true));
    const slotText = o.text_slot ? slotValues[o.text_slot] : undefined;
    return {
      id: o.id ?? `overlay-${idx + 1}`,
      type: o.type,
      text: String(slotText ?? o.text ?? "").trim(),
      start,
      end: round3(Math.min(durationSec, end)),
      animation: o.animation ?? "slide_in_left",
      x_pct: Number(o.position?.x_pct ?? 8),
      y_pct: Number(o.position?.y_pct ?? 16),
      bg_color: o.style?.bg_color ?? "#111111E0",
      text_color: o.style?.text_color ?? "#FFFFFF",
      font_size_px: Number(o.style?.font_size_px ?? 48),
    };
  });

  const captionGroups = groupWordsIntoCaptions(words, template.captions.grouping);
  const sfx = (template.audio?.sfx ?? [])
    .map((item) => ({
      id: String(item.id ?? "pop"),
      at_s: round3(Math.min(durationSec, Math.max(0, Number(item.at_s ?? 0) * scale))),
      gain_db: Number(item.gain_db ?? -12),
    }))
    .filter((item) => item.at_s < durationSec);

  return {
    durationSec,
    fps: template.canvas.fps,
    scenes,
    overlays,
    captionGroups,
    sfx,
  };
}
