/**
 * Типы, валидатор и детерминированный компилятор динамических видеошаблонов из референсов.
 * Поддерживает 2 ветки: общие шаблоны (scope='global', от администратора) и личные (scope='user').
 * Все клиентские строки - с коротким дефисом '-', без упоминания сторонних сервисов.
 */
import { z } from "zod";
import {
  VIDEO_TEMPLATE_RENDER_CREDITS,
  type VideoTemplateCatalogEntry,
  type VideoTemplateSlotField,
} from "./catalog";
import { VideoTemplateSchema, validateVideoTemplate, type VideoTemplate } from "./schema";
import { TEMPLATE_PREVIEWS, templatePreviewPath } from "./previews";
import {
  ASSEMBLY_FORMAT_META,
  NICHE_SHOWCASE_TEMPLATES,
  normalizeAssemblyFormat,
  normalizeTemplateNiche,
  type NicheShowcaseTemplate,
  type TemplateAssemblyFormat,
  type TemplateNiche,
} from "./niche-showcase";

export type TemplateScope = "global" | "user";
export type TemplateMode = "video_montage" | "photo_to_video_montage";

export const TemplateInputFieldSchema = z.object({
  key: z.string().min(1).max(64).regex(/^[a-z0-9_]+$/),
  type: z.enum(["photo", "video", "text", "voice"]).default("text"),
  label_ru: z.string().min(1).max(120),
  label_en: z.string().min(1).max(120),
  placeholder_ru: z.string().max(240).default(""),
  placeholder_en: z.string().max(240).default(""),
  default_ru: z.string().max(300).default(""),
  default_en: z.string().max(300).default(""),
  required: z.boolean().default(false),
  max_length: z.number().int().min(10).max(2000).optional(),
});

export type TemplateInputField = z.infer<typeof TemplateInputFieldSchema>;

export const ReferenceKeyframeSchema = z.object({
  time_sec: z.number().min(0).max(600),
  url: z.string().max(2000).optional(),
  storage_path: z.string().max(500).optional(),
  caption: z.string().max(300).optional(),
});

export type ReferenceKeyframe = z.infer<typeof ReferenceKeyframeSchema>;

export const VisualSceneBlueprintSchema = z.object({
  id: z.string().min(1).max(64),
  start_sec: z.number().min(0).max(600),
  end_sec: z.number().min(0).max(600),
  shot_scale: z.enum(["ecu", "cu", "mcu", "ms", "mls", "ws"]).default("mcu"),
  angle: z.enum(["eye", "low", "high", "overhead"]).default("eye"),
  focal_mm: z.number().min(14).max(200).default(35),
  camera_move: z.enum(["static", "punch_in", "pan", "handheld", "whip_pan"]).default("punch_in"),
  punch_in: z.number().min(1).max(1.4).default(1.06),
  pan_x: z.number().min(-0.15).max(0.15).default(0),
  pan_y: z.number().min(-0.15).max(0.15).default(0),
  transition_out: z.enum(["hard_cut", "dissolve", "wipe", "blur_flash", "flash"]).default("hard_cut"),
  transition_frames: z.number().int().min(0).max(24).default(0),
  subject_action: z.string().max(400).default(""),
  lighting_note: z.string().max(300).default(""),
});

export const VisualBlueprintSchema = z.object({
  aspect: z.enum(["9:16", "16:9", "1:1"]).default("9:16"),
  fps: z.number().min(24).max(60).default(30),
  duration_sec: z.number().min(3).max(180).default(10),
  location: z.string().max(400).default(""),
  atmosphere: z.string().max(400).default(""),
  palette_hex: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(8).default(["#111111", "#FFFFFF"]),
  color_grade: z.string().max(300).default(""),
  lighting: z.object({
    key_direction: z.string().max(120).default("front_soft"),
    quality: z.enum(["soft", "hard", "mixed"]).default("soft"),
    practicals: z.array(z.string().max(80)).max(6).default([]),
  }).default({ key_direction: "front_soft", quality: "soft", practicals: [] }),
  typography: z.object({
    style: z.enum(["word_pop", "karaoke_box", "clean_bold", "type_on"]).default("word_pop"),
    font_family: z.string().min(1).max(80).default("Noto Sans"),
    weight: z.number().int().min(400).max(900).default(800),
    size_px: z.number().int().min(36).max(130).default(82),
    case: z.enum(["upper", "lower", "none"]).default("upper"),
    base_hex: z.string().regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/).default("#FFFFFF"),
    active_hex: z.string().regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/).default("#FFE14D"),
    stroke_hex: z.string().regex(/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/).default("#000000"),
    stroke_px: z.number().min(0).max(16).default(6),
    anchor: z.enum(["below_chin", "lower_third", "center"]).default("below_chin"),
    y_pct: z.number().min(20).max(86).default(68),
  }).default({
    style: "word_pop",
    font_family: "Noto Sans",
    weight: 800,
    size_px: 82,
    case: "upper",
    base_hex: "#FFFFFF",
    active_hex: "#FFE14D",
    stroke_hex: "#000000",
    stroke_px: 6,
    anchor: "below_chin",
    y_pct: 68,
  }),
  scenes: z.array(VisualSceneBlueprintSchema).min(1).max(24),
  audio_rhythm: z.object({
    trim_pauses: z.boolean().default(true),
    music_gain_db: z.number().min(-36).max(-10).default(-22),
    has_hit_accents: z.boolean().default(true),
  }).default({ trim_pauses: true, music_gain_db: -22, has_hit_accents: true }),
});

export type VisualBlueprint = z.infer<typeof VisualBlueprintSchema>;

export interface DynamicVideoTemplate {
  id: string;
  slug: string;
  scope: TemplateScope;
  owner_user_id: string | null;
  title_ru: string;
  title_en: string;
  description_ru: string;
  description_en: string;
  category: string;
  niche?: TemplateNiche;
  assembly_format?: TemplateAssemblyFormat;
  required_inputs?: string[] | { ru: string; en: string };
  mode: TemplateMode;
  preview_url: string | null;
  preview_video_url?: string | null;
  poster_url?: string | null;
  source_video_url: string | null;
  reference_keyframes_json: ReferenceKeyframe[];
  visual_blueprint_json: Partial<VisualBlueprint>;
  spec_json: VideoTemplate;
  input_schema_json: TemplateInputField[];
  ai_prompt_template: string | null;
  credits_cost: number;
  is_published: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReferenceAnalysisDraft {
  slug: string;
  title_ru: string;
  title_en: string;
  description_ru: string;
  description_en: string;
  category: string;
  mode: TemplateMode;
  credits_cost: number;
  ai_prompt_template: string;
  input_schema_json: TemplateInputField[];
  visual_blueprint_json: VisualBlueprint;
  spec_json: VideoTemplate;
  preview_url: string | null;
  source_video_url: string | null;
  reference_keyframes_json: ReferenceKeyframe[];
}

export interface UnifiedTemplateEntry extends VideoTemplateCatalogEntry {
  source: "builtin" | "global" | "user";
  dbId?: string;
  slug: string;
  mode: TemplateMode;
  category: string;
  niche: TemplateNiche;
  assemblyFormat: TemplateAssemblyFormat;
  requiredInputs: { ru: string; en: string };
  previewUrl?: string | null;
  previewVideoUrl?: string | null;
  posterUrl?: string | null;
  supportsInteriorTransform?: boolean;
  previewKind?: "sample" | "teaser";
  previewSec?: number;
  isPublished: boolean;
  aiPromptTemplate?: string | null;
  visualBlueprint?: Partial<VisualBlueprint>;
  inputSchema?: TemplateInputField[];
}

/** Заменяет длинные тире на короткий дефис по стандарту xReels. */
export function sanitizeTemplateCopy(text: string): string {
  return String(text ?? "")
    .replace(/[—–]/g, "-")
    .replace(/s+-s+/g, " - ")
    .trim();
}

const CYR_MAP: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z",
  и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

export function slugifyTemplateTitle(title: string, suffix = ""): string {
  const base = String(title ?? "")
    .toLowerCase()
    .split("")
    .map((ch) => CYR_MAP[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 44);
  const cleanSuffix = suffix.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 8);
  const joined = [base || "ref-template", cleanSuffix].filter(Boolean).join("-");
  return joined.slice(0, 60);
}

/**
 * Детерминированный компилятор VisualBlueprint -> валидный VideoTemplate (spec_json),
 * полностью совместимый с рендер-воркером.
 */
export function compileBlueprintToSpec(
  blueprint: VisualBlueprint,
  options: {
    templateId: string;
    name: string;
    description?: string;
    category?: string;
    inputFields?: TemplateInputField[];
  },
): VideoTemplate {
  const safeId = options.templateId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "ref_template_v1";
  const w = blueprint.aspect === "16:9" ? 1920 : blueprint.aspect === "1:1" ? 1080 : 1080;
  const h = blueprint.aspect === "16:9" ? 1080 : blueprint.aspect === "1:1" ? 1080 : 1920;

  const scenes = blueprint.scenes.map((sc, idx) => {
    const start = Math.max(0, Number(sc.start_sec.toFixed(2)));
    const end = Math.max(start + 0.5, Number(sc.end_sec.toFixed(2)));
    return {
      id: sc.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || `scene_${idx + 1}`,
      start,
      end,
      source: "avatar_video",
      camera: {
        punch_in: Math.max(1, Math.min(1.4, Number(sc.punch_in ?? 1.04))),
        pan_x: Math.max(-0.15, Math.min(0.15, Number(sc.pan_x ?? 0))),
        pan_y: Math.max(-0.15, Math.min(0.15, Number(sc.pan_y ?? 0))),
      },
      transition_out: {
        type: sc.transition_out ?? "hard_cut",
        duration_frames: sc.transition_out === "hard_cut" ? 0 : Math.max(2, Math.min(18, sc.transition_frames || 6)),
      },
    };
  });

  const extraSlots: Record<string, { type: "text" | "image" | "video" | "audio"; required: boolean; label: string; default_value: string }> = {};
  for (const field of options.inputFields ?? []) {
    if (field.type === "text") {
      extraSlots[field.key] = {
        type: "text",
        required: field.required,
        label: sanitizeTemplateCopy(field.label_ru),
        default_value: sanitizeTemplateCopy(field.default_ru),
      };
    }
  }

  const sfx = blueprint.audio_rhythm.has_hit_accents
    ? scenes.slice(1, 6).map((sc, idx) => ({
        id: `whoosh_${idx + 1}`,
        at_s: sc.start,
        gain_db: -14,
      }))
    : [];

  const candidate = {
    schema_version: 1 as const,
    template_id: safeId,
    name: sanitizeTemplateCopy(options.name).slice(0, 120) || "Видеошаблон",
    description: sanitizeTemplateCopy(options.description ?? "").slice(0, 500),
    category: options.category || "viral",
    canvas: {
      w,
      h,
      fps: Math.max(24, Math.min(60, Math.round(blueprint.fps || 30))),
    },
    duration: {
      mode: "follow_voice" as const,
      min_s: Math.max(3, Math.min(30, Math.round(Math.min(5, blueprint.duration_sec)))),
      max_s: Math.max(15, Math.min(180, Math.round(Math.max(45, blueprint.duration_sec * 1.5)))),
      target_s: Math.max(3, Math.min(120, Math.round(blueprint.duration_sec))),
    },
    slots: {
      avatar_video: { type: "video" as const, required: true },
      voice: { type: "audio" as const, required: false },
      script_text: { type: "text" as const, required: true },
      music: { type: "audio" as const, required: false },
      brand: { logo: null, colors: {}, font: null },
      ...(Object.keys(extraSlots).length > 0 ? { extra: extraSlots } : {}),
    },
    scenes,
    captions: {
      style: blueprint.typography.style,
      font: {
        family: blueprint.typography.font_family || "Noto Sans",
        weight: blueprint.typography.weight || 800,
        size_px: blueprint.typography.size_px || 82,
        case: blueprint.typography.case || "upper",
      },
      colors: {
        base: blueprint.typography.base_hex || "#FFFFFF",
        active: blueprint.typography.active_hex || "#FFE14D",
        stroke: blueprint.typography.stroke_hex || "#000000",
        stroke_px: blueprint.typography.stroke_px ?? 6,
      },
      position: {
        anchor: blueprint.typography.anchor || "below_chin",
        y_pct: blueprint.typography.y_pct ?? 68,
        avoid_face: true,
      },
      safe_zone: {
        top_pct: 12,
        bottom_pct: 20,
        right_pct: 15,
        left_pct: 6,
      },
      grouping: {
        max_words: 3,
        max_chars: 18,
      },
      animation: {
        in: "slide_up_pop" as const,
        in_ms: 140,
        per_word: true,
        highlight: "active_word" as const,
      },
      timing_source: "whisperx_alignment_of_script" as const,
    },
    overlays: [],
    audio: {
      music_gain_db: blueprint.audio_rhythm.music_gain_db ?? -22,
      duck_under_voice: true,
      loudness_lufs: -14,
      sfx,
      trimSilences: {
        enabled: blueprint.audio_rhythm.trim_pauses,
        minSilenceSec: 0.25,
        noiseDb: -32,
        padSec: 0.04,
      },
    },
    uniquification: {
      enabled: true,
      crf_range: [18, 21] as [number, number],
      brightness_jitter: 0.008,
      contrast_jitter: 0.015,
      saturation_jitter: 0.018,
      noise_strength: 1,
      audio_tempo_jitter: 0.003,
      strip_metadata: true,
    },
    qa: {
      no_caption_on_face: true,
      music_not_shorter_than_video: true,
    },
  };

  return VideoTemplateSchema.parse(candidate);
}

/**
 * Собирает финальный 1-в-1 промпт для режима photo_to_video_montage:
 * жёстко фиксирует лицо/образ пользователя из фото + точное копирование композиции,
 * ракурса, освещения, цветокоррекции и движения камеры из visual_blueprint референса.
 */
export function buildPhotoToVideoPrompt(
  template: Pick<DynamicVideoTemplate, "ai_prompt_template" | "visual_blueprint_json" | "title_en" | "title_ru">,
  inputs: {
    scriptText?: string;
    slotValues?: Record<string, string>;
    language?: "ru" | "en";
  },
): string {
  const bp = template.visual_blueprint_json ?? {};
  let basePrompt = (template.ai_prompt_template ?? "").trim();

  for (const [k, v] of Object.entries(inputs.slotValues ?? {})) {
    const cleanVal = sanitizeTemplateCopy(v);
    basePrompt = basePrompt.replaceAll(`{{${k}}}`, cleanVal);
  }
  basePrompt = basePrompt.replaceAll("{{script_text}}", sanitizeTemplateCopy(inputs.scriptText ?? ""));

  const blueprintDirectives: string[] = [
    "Reproduce the reference video visual 1-to-1 with exact framing, camera angle, lighting, color grading, and motion.",
    "Preserve the exact face, identity, hair, and likeness of the person from the user's uploaded photo throughout every frame.",
    "Clean raw cinematic footage only: NO burned-in subtitles, NO on-screen text, NO logos, NO watermarks.",
  ];

  if (bp.location) blueprintDirectives.push(`Setting & background: ${bp.location}.`);
  if (bp.atmosphere) blueprintDirectives.push(`Atmosphere: ${bp.atmosphere}.`);
  if (bp.color_grade) blueprintDirectives.push(`Color grade: ${bp.color_grade}.`);
  if (Array.isArray(bp.palette_hex) && bp.palette_hex.length > 0) {
    blueprintDirectives.push(`Color palette: ${bp.palette_hex.join(", ")}.`);
  }
  if (bp.lighting?.key_direction) {
    blueprintDirectives.push(
      `Lighting: ${bp.lighting.quality ?? "soft"} key light from ${bp.lighting.key_direction}${
        bp.lighting.practicals?.length ? `, practicals: ${bp.lighting.practicals.join(", ")}` : ""
      }.`,
    );
  }
  if (Array.isArray(bp.scenes) && bp.scenes.length > 0) {
    const first = bp.scenes[0]!;
    blueprintDirectives.push(
      `Camera: ${first.shot_scale} shot, ${first.focal_mm}mm lens, ${first.angle} angle, motion: ${first.camera_move}.`,
    );
    if (first.subject_action) {
      blueprintDirectives.push(`Action: ${first.subject_action}.`);
    }
  }

  const combined = [basePrompt, ...blueprintDirectives].filter(Boolean).join(" ");
  return combined.slice(0, 4000);
}

/** Преобразует запись из public.video_templates в единую карточку каталога. */
export function dynamicRowToUnifiedEntry(row: DynamicVideoTemplate): UnifiedTemplateEntry {
  const slotFields: VideoTemplateSlotField[] = (row.input_schema_json ?? [])
    .filter((f) => f.type === "text" || f.type === "voice")
    .map((f) => ({
      key: f.key,
      label: { ru: sanitizeTemplateCopy(f.label_ru), en: sanitizeTemplateCopy(f.label_en) },
      placeholder: { ru: sanitizeTemplateCopy(f.placeholder_ru), en: sanitizeTemplateCopy(f.placeholder_en) },
      defaultValue: { ru: sanitizeTemplateCopy(f.default_ru), en: sanitizeTemplateCopy(f.default_en) },
      required: f.required,
      ...(typeof f.max_length === "number" ? { maxLength: f.max_length } : {}),
    }));

  const niche = normalizeTemplateNiche(row.niche, row.category);
  const assemblyFormat = normalizeAssemblyFormat(row.assembly_format, row.mode);
  const fmtMeta = ASSEMBLY_FORMAT_META[assemblyFormat];
  const parsedRequiredInputs = (() => {
    const raw = row.required_inputs;
    if (Array.isArray(raw) && raw.length > 0) {
      const joined = sanitizeTemplateCopy(raw.join(", "));
      return { ru: joined, en: joined };
    }
    if (raw && typeof raw === "object" && "ru" in raw && "en" in raw) {
      return {
        ru: sanitizeTemplateCopy(String(raw.ru || fmtMeta.defaultInputs.ru)),
        en: sanitizeTemplateCopy(String(raw.en || fmtMeta.defaultInputs.en)),
      };
    }
    return fmtMeta.defaultInputs;
  })();

  return {
    id: row.slug,
    dbId: row.id,
    slug: row.slug,
    source: row.scope === "user" ? "user" : "global",
    mode: row.mode,
    category: row.category || niche,
    niche,
    assemblyFormat,
    requiredInputs: parsedRequiredInputs,
    credits: row.credits_cost || VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: sanitizeTemplateCopy(row.title_ru),
      en: sanitizeTemplateCopy(row.title_en),
    },
    badge: fmtMeta.badge,
    description: {
      ru: sanitizeTemplateCopy(row.description_ru),
      en: sanitizeTemplateCopy(row.description_en),
    },
    previewUrl: row.poster_url || row.preview_url,
    previewVideoUrl: row.preview_video_url || row.source_video_url || null,
    posterUrl: row.poster_url || row.preview_url || null,
    supportsInteriorTransform: niche === "real_estate" && assemblyFormat !== "avatar_voice",
    isPublished: row.is_published,
    supportsHookTitle: slotFields.some((f) => f.key === "hook_text"),
    defaultHookTitle: {
      ru: slotFields.find((f) => f.key === "hook_text")?.defaultValue.ru ?? "",
      en: slotFields.find((f) => f.key === "hook_text")?.defaultValue.en ?? "",
    },
    slotFields,
    aiPromptTemplate: row.ai_prompt_template,
    visualBlueprint: row.visual_blueprint_json,
    inputSchema: row.input_schema_json,
  };
}

function previewMeta(id: string): Pick<UnifiedTemplateEntry, "previewKind" | "previewSec"> {
  const m = TEMPLATE_PREVIEWS[id];
  return m ? { previewKind: m.kind, previewSec: m.sec } : {};
}

export function nicheShowcaseToUnifiedEntry(tpl: NicheShowcaseTemplate): UnifiedTemplateEntry {
  const fmtMeta = ASSEMBLY_FORMAT_META[tpl.assemblyFormat];
  return {
    id: tpl.id,
    slug: tpl.id,
    source: "builtin",
    mode: tpl.mode,
    category: tpl.niche,
    niche: tpl.niche,
    assemblyFormat: tpl.assemblyFormat,
    requiredInputs: tpl.requiredInputs,
    credits: tpl.credits,
    title: tpl.title,
    badge: fmtMeta.badge,
    description: tpl.description,
    previewUrl: tpl.posterUrl,
    previewVideoUrl: tpl.previewVideoUrl,
    posterUrl: tpl.posterUrl,
    supportsInteriorTransform: Boolean(tpl.supportsInteriorTransform),
    ...previewMeta(tpl.id),
    isPublished: true,
    supportsHookTitle: tpl.slotFields.some((f) => f.key === "hook_text"),
    defaultHookTitle: {
      ru: tpl.slotFields.find((f) => f.key === "hook_text")?.defaultValue.ru ?? "",
      en: tpl.slotFields.find((f) => f.key === "hook_text")?.defaultValue.en ?? "",
    },
    slotFields: tpl.slotFields,
    aiPromptTemplate: tpl.aiPromptTemplate,
  };
}

/** Объединяет витрину нишевых шаблонов, встроенный каталог и динамические шаблоны из БД. */
export function mergeCatalogWithDynamicTemplates(
  builtIn: readonly VideoTemplateCatalogEntry[],
  dynamicRows: readonly DynamicVideoTemplate[],
): UnifiedTemplateEntry[] {
  const showcaseUnified: UnifiedTemplateEntry[] = NICHE_SHOWCASE_TEMPLATES.map(nicheShowcaseToUnifiedEntry);
  const builtInUnified: UnifiedTemplateEntry[] = builtIn.map((item) => ({
    ...item,
    slug: item.id,
    source: "builtin",
    mode: "video_montage",
    category: "content",
    niche: "content",
    assemblyFormat: "avatar_voice",
    requiredInputs: ASSEMBLY_FORMAT_META.avatar_voice.defaultInputs,
    isPublished: true,
    ...(TEMPLATE_PREVIEWS[item.id]
      ? {
          previewUrl: templatePreviewPath(item.id, "webp"),
          previewVideoUrl: templatePreviewPath(item.id, "mp4"),
          posterUrl: templatePreviewPath(item.id, "webp"),
          ...previewMeta(item.id),
        }
      : {}),
  }));

  const seen = new Set<string>();
  const dynamicUnified: UnifiedTemplateEntry[] = [];
  for (const row of dynamicRows) {
    if (seen.has(row.slug)) continue;
    seen.add(row.slug);
    dynamicUnified.push(dynamicRowToUnifiedEntry(row));
  }

  const remainingShowcase = showcaseUnified.filter((t) => {
    if (seen.has(t.slug)) return false;
    seen.add(t.slug);
    return true;
  });

  const remainingBuiltIn = builtInUnified.filter((t) => {
    if (seen.has(t.slug)) return false;
    seen.add(t.slug);
    return true;
  });

  return [...remainingShowcase, ...dynamicUnified, ...remainingBuiltIn];
}

export function validateDynamicSpecJson(raw: unknown): { ok: true; spec: VideoTemplate } | { ok: false; error: string } {
  const res = validateVideoTemplate(raw);
  if (res.ok) return { ok: true, spec: res.template };
  return {
    ok: false,
    error: res.errors.map((e) => `${e.path}: ${e.message}`).join("; ").slice(0, 400),
  };
}
