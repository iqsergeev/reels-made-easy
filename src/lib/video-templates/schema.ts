import { z } from "zod";
import kostyaStarter from "./examples/kostya-montazh-01.json";
import walkTalk3dStarter from "./examples/walk-talk-3d-bold-v1.json";
import walkTalk3dV2Starter from "./examples/walk_talk_3d_bold_v2.json";
import whenPunchlineStarter from "./examples/when_punchline_v1.json";
import inCarSituationalStarter from "./examples/in_car_situational_v1.json";
import screenChatDialogueStarter from "./examples/screen_chat_dialogue_v1.json";
import commentHookReplyStarter from "./examples/comment_hook_reply_v1.json";

const HexColorSchema = z
  .string()
  .regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, "Expected HEX color like #FFFFFF or #000000CC");

export const TemplateCanvasSchema = z.object({
  w: z.number().int().min(360).max(3840).default(1080),
  h: z.number().int().min(360).max(3840).default(1920),
  fps: z.number().min(15).max(120).default(30),
});

export const TemplateDurationSchema = z
  .object({
    mode: z.enum(["follow_voice", "fixed"]).default("follow_voice"),
    min_s: z.number().min(1).max(600).default(5),
    max_s: z.number().min(1).max(600).default(90),
    target_s: z.number().min(1).max(600).optional(),
  })
  .refine((d) => d.max_s >= d.min_s, { message: "duration.max_s must be >= duration.min_s" });

export const TemplateSlotDefSchema = z.object({
  type: z.enum(["video", "audio", "text", "image"]),
  required: z.boolean().default(false),
  label: z.string().max(120).optional(),
  default_value: z.string().max(2000).optional(),
});

export const TemplateBrandSlotSchema = z.object({
  logo: z.string().nullable().default(null),
  colors: z.record(z.string(), z.string()).default({}),
  font: z.string().nullable().default(null),
});

export const TemplateSlotsSchema = z.object({
  avatar_video: TemplateSlotDefSchema.default({ type: "video", required: true }),
  voice: TemplateSlotDefSchema.default({ type: "audio", required: true }),
  script_text: TemplateSlotDefSchema.default({ type: "text", required: true }),
  music: TemplateSlotDefSchema.default({ type: "audio", required: false }),
  brand: TemplateBrandSlotSchema.default({ logo: null, colors: {}, font: null }),
  extra: z.record(z.string(), TemplateSlotDefSchema).optional(),
});

export const TemplateSceneCameraSchema = z.object({
  punch_in: z.number().min(1).max(1.5).optional(),
  pan_x: z.number().min(-0.2).max(0.2).optional(),
  pan_y: z.number().min(-0.2).max(0.2).optional(),
});

export const TemplateTransitionSchema = z.object({
  type: z.enum(["hard_cut", "dissolve", "wipe", "blur_flash", "flash"]).default("hard_cut"),
  duration_frames: z.number().int().min(0).max(60).optional(),
});

export const TemplateSceneSchema = z
  .object({
    id: z.string().min(1).max(64),
    start: z.number().min(0),
    end: z.number().min(0),
    start_word: z.number().int().min(0).optional(),
    end_word: z.number().int().min(0).optional(),
    source: z.string().min(1).default("avatar_video"),
    camera: TemplateSceneCameraSchema.optional(),
    transition_out: TemplateTransitionSchema.optional(),
  })
  .refine((s) => s.end >= s.start, { message: "scene.end must be >= scene.start" });

export const TemplateCaptionsSchema = z.object({
  style: z.enum(["word_pop", "karaoke_box", "clean_bold", "type_on"]).default("word_pop"),
  font: z.object({
    family: z.string().min(1).max(100).default("Noto Sans"),
    weight: z.number().int().min(100).max(900).default(800),
    size_px: z.number().int().min(24).max(180).default(84),
    case: z.enum(["upper", "lower", "none"]).default("upper"),
  }),
  colors: z.object({
    base: HexColorSchema.default("#FFFFFF"),
    active: HexColorSchema.default("#FFE14D"),
    stroke: HexColorSchema.default("#000000"),
    stroke_px: z.number().min(0).max(24).default(6),
    bg: HexColorSchema.optional(),
  }),
  position: z.object({
    anchor: z.enum(["below_chin", "lower_third", "center"]).default("below_chin"),
    y_pct: z.number().min(15).max(88).default(68),
    avoid_face: z.boolean().default(true),
  }),
  safe_zone: z.object({
    top_pct: z.number().min(0).max(40).default(12),
    bottom_pct: z.number().min(0).max(40).default(20),
    right_pct: z.number().min(0).max(40).default(15),
    left_pct: z.number().min(0).max(40).default(6),
  }),
  grouping: z.object({
    max_words: z.number().int().min(1).max(8).default(3),
    max_chars: z.number().int().min(6).max(60).default(18),
  }),
  animation: z.object({
    in: z.enum(["slide_up_pop", "pop", "fade", "slide_in_left", "none"]).default("slide_up_pop"),
    in_ms: z.number().int().min(0).max(1000).default(140),
    per_word: z.boolean().default(true),
    highlight: z.enum(["active_word", "box", "scale", "none"]).default("active_word"),
  }),
  timing_source: z
    .enum(["whisperx_alignment_of_script", "ffmpeg_speech_alignment_fallback"])
    .default("whisperx_alignment_of_script"),
});

export const TemplateOverlaySchema = z
  .object({
    id: z.string().min(1).max(64).optional(),
    type: z.enum(["title", "badge", "lower_third", "progress_bar", "sticker"]),
    text_slot: z.string().min(1).max(64).optional(),
    text: z.string().max(300).optional(),
    start: z.number().min(0),
    end: z.number().min(0),
    start_word: z.number().int().min(0).optional(),
    end_word: z.number().int().min(0).optional(),
    animation: z
      .enum(["slide_in_left", "slide_in_right", "slide_up_pop", "fade", "pop", "none"])
      .default("slide_in_left"),
    position: z
      .object({
        x_pct: z.number().min(0).max(100).default(8),
        y_pct: z.number().min(0).max(100).default(18),
      })
      .optional(),
    style: z
      .object({
        bg_color: HexColorSchema.optional(),
        text_color: HexColorSchema.optional(),
        font_size_px: z.number().int().min(20).max(140).optional(),
      })
      .optional(),
  })
  .refine((o) => o.end >= o.start, { message: "overlay.end must be >= overlay.start" });

export const TemplateAudioSfxSchema = z.object({
  id: z.string().min(1).max(64),
  at_s: z.number().min(0),
  gain_db: z.number().min(-40).max(12).default(-10),
});

export const TemplateTrimSilencesSchema = z.object({
  enabled: z.boolean().default(false),
  minSilenceSec: z.number().min(0.08).max(2).default(0.22),
  noiseDb: z.number().min(-60).max(-10).default(-32),
  padSec: z.number().min(0).max(0.15).default(0.04),
});

export const TemplateBackgroundBeatSchema = z.object({
  enabled: z.boolean().default(false),
  bpm: z.number().min(60).max(200).default(120),
  gainDb: z.number().min(-40).max(0).default(-18),
  style: z.enum(["soft_pulse", "lo_fi", "electronic"]).default("soft_pulse"),
});

export const TemplateAudioSchema = z.object({
  music_gain_db: z.number().min(-48).max(0).default(-22),
  duck_under_voice: z.boolean().default(true),
  loudness_lufs: z.number().min(-24).max(-8).default(-14),
  sfx: z.array(TemplateAudioSfxSchema).default([]),
  trimSilences: TemplateTrimSilencesSchema.optional(),
  backgroundBeat: TemplateBackgroundBeatSchema.optional(),
});

export const TemplateUniquificationSchema = z.object({
  enabled: z.boolean().default(true),
  crf_range: z
    .tuple([z.number().int().min(14).max(28), z.number().int().min(14).max(28)])
    .refine(([min, max]) => max >= min, { message: "crf_range[1] must be >= crf_range[0]" })
    .default([18, 21]),
  brightness_jitter: z.number().min(0).max(0.05).default(0.012),
  contrast_jitter: z.number().min(0).max(0.08).default(0.02),
  saturation_jitter: z.number().min(0).max(0.08).default(0.025),
  noise_strength: z.number().int().min(0).max(8).default(2),
  audio_tempo_jitter: z.number().min(0).max(0.02).default(0.004),
  strip_metadata: z.boolean().default(true),
});

export const TemplateQaSchema = z.object({
  no_caption_on_face: z.boolean().default(true),
  music_not_shorter_than_video: z.boolean().default(true),
});

export const VideoTemplateSchema = z.object({
  template_id: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9][a-z0-9_-]*$/, "template_id must be lowercase slug (a-z, 0-9, -, _)"),
  version: z.number().int().min(1).default(1),
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(500).optional(),
  canvas: TemplateCanvasSchema,
  duration: TemplateDurationSchema,
  slots: TemplateSlotsSchema,
  scenes: z.array(TemplateSceneSchema).min(1),
  captions: TemplateCaptionsSchema,
  overlays: z.array(TemplateOverlaySchema).default([]),
  audio: TemplateAudioSchema.default({
    music_gain_db: -22,
    duck_under_voice: true,
    loudness_lufs: -14,
    sfx: [],
  }),
  uniquification: TemplateUniquificationSchema.default({
    enabled: true,
    crf_range: [18, 21],
    brightness_jitter: 0.012,
    contrast_jitter: 0.02,
    saturation_jitter: 0.025,
    noise_strength: 2,
    audio_tempo_jitter: 0.004,
    strip_metadata: true,
  }),
  qa: TemplateQaSchema.default({
    no_caption_on_face: true,
    music_not_shorter_than_video: true,
  }),
});

export type VideoTemplate = z.infer<typeof VideoTemplateSchema>;
export type TemplateScene = z.infer<typeof TemplateSceneSchema>;
export type TemplateOverlay = z.infer<typeof TemplateOverlaySchema>;
export type TemplateCaptions = z.infer<typeof TemplateCaptionsSchema>;
export type TemplateUniquification = z.infer<typeof TemplateUniquificationSchema>;

export type TemplateValidationResult =
  | { ok: true; template: VideoTemplate }
  | { ok: false; errors: { path: string; message: string }[] };


/** Определяет формат эталонного шаблона Контент-завода (schemaVersion + templateId). */
export function isContentFactoryTemplate(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return typeof obj.templateId === "string" && typeof obj.schemaVersion === "string";
}

/**
 * Конвертирует эталонный JSON-шаблон Контент-завода (например, Walk & Talk 3D Bold v1)
 * в канонический VideoTemplate для единого пайплайна рендера xReels.
 */
export function convertContentFactoryTemplate(raw: Record<string, unknown>): Record<string, unknown> {
  const canvasRaw = (raw.canvas ?? {}) as Record<string, unknown>;
  const masterRes = (canvasRaw.masterResolution ?? {}) as Record<string, unknown>;
  const safeZones = (canvasRaw.safeZonesPercent ?? {}) as Record<string, unknown>;
  const w = Number(masterRes.width ?? 1080);
  const h = Number(masterRes.height ?? 1920);
  const fps = Number(canvasRaw.fps ?? 30);

  const refRaw = (raw.referenceSource ?? {}) as Record<string, unknown>;
  const refDur = Number(refRaw.durationSec ?? 30);

  const palette = (raw.palette ?? {}) as Record<string, unknown>;
  const regText = (palette.regularText ?? {}) as Record<string, unknown>;
  const accents = (palette.accents ?? {}) as Record<string, Record<string, unknown>>;
  const firstAccent = Object.values(accents)[0] ?? {};

  const typo = (raw.typography ?? {}) as Record<string, unknown>;
  const regWord = (typo.regularWord ?? {}) as Record<string, unknown>;
  const popIn = (regWord.popIn ?? {}) as Record<string, unknown>;
  const textTransform = String(typo.textTransform ?? "none");
  const fontCase = textTransform === "uppercase" ? "upper" : textTransform === "lowercase" ? "lower" : "none";
  const fontSizePx = Math.max(36, Math.min(140, Math.round(((Number(regWord.fontSizePercentOfWidth ?? 8.0) / 100) * w))));

  const cam = (raw.cameraAndRhythm ?? {}) as Record<string, unknown>;
  const punch = (cam.punchInOnLongTakes ?? {}) as Record<string, unknown>;
  const zoomLevels = Array.isArray(punch.zoomLevels) ? punch.zoomLevels.map(Number) : [1.0, 1.08];
  const intervalSec = Number(punch.intervalSec ?? 4.5);

  const scenes: Record<string, unknown>[] = [];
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

  const audioRaw = (raw.audio ?? {}) as Record<string, unknown>;
  const norm = (audioRaw.speechNormalization ?? {}) as Record<string, unknown>;
  const bgMusic = (audioRaw.backgroundMusic ?? {}) as Record<string, unknown>;

  const uniqRaw = (raw.uniquification ?? {}) as Record<string, unknown>;
  const vis = (uniqRaw.visualMicroPerturbation ?? {}) as Record<string, unknown>;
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
      avatar_video: { type: "video", required: true, label: "Исходное видео спикера или аватара" },
      voice: { type: "audio", required: false, label: "Отдельная озвучка (если не в видео)" },
      script_text: { type: "text", required: true, label: "Утверждённый текст ролика" },
      music: { type: "audio", required: false, label: "Фоновый бит (опционально)" },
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
        base: typeof regText.fill === "string" && /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(regText.fill) ? regText.fill : "#FFFFFF",
        active: typeof firstAccent.fill === "string" && /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(firstAccent.fill) ? firstAccent.fill : "#1E90FF",
        stroke: typeof firstAccent.outline === "string" && /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(firstAccent.outline) ? firstAccent.outline : "#000000",
        stroke_px: Math.max(2, Number(regWord.strokeWidthPx ?? 4)),
      },
      position: {
        anchor: "below_chin",
        y_pct: Number(typo.anchorYPercent ?? 56),
        avoid_face: true,
      },
      safe_zone: {
        top_pct: Number(safeZones.top ?? 12),
        bottom_pct: Number(safeZones.bottom ?? 20),
        right_pct: Number(safeZones.right ?? 14),
        left_pct: Number(safeZones.left ?? 6),
      },
      grouping: {
        max_words: Number(typo.maxWordsPerBeat ?? 2),
        max_chars: 18,
      },
      animation: {
        in: "slide_up_pop",
        in_ms: Number(popIn.durationMs ?? 110),
        per_word: true,
        highlight: "active_word",
      },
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
    qa: {
      no_caption_on_face: true,
      music_not_shorter_than_video: true,
    },
  };
}

export function validateVideoTemplate(raw: unknown): TemplateValidationResult {
  const candidate = isContentFactoryTemplate(raw) ? convertContentFactoryTemplate(raw) : raw;
  const parsed = VideoTemplateSchema.safeParse(candidate);
  if (parsed.success) {
    return { ok: true, template: parsed.data };
  }
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => ({
      path: issue.path.join(".") || "(root)",
      message: issue.message,
    })),
  };
}

export const STARTER_VIDEO_TEMPLATES: VideoTemplate[] = [
  VideoTemplateSchema.parse(convertContentFactoryTemplate(walkTalk3dStarter as Record<string, unknown>)),
  VideoTemplateSchema.parse(kostyaStarter),
  VideoTemplateSchema.parse(walkTalk3dV2Starter),
  VideoTemplateSchema.parse(whenPunchlineStarter),
  VideoTemplateSchema.parse(inCarSituationalStarter),
  VideoTemplateSchema.parse(screenChatDialogueStarter),
  VideoTemplateSchema.parse(commentHookReplyStarter),
];
