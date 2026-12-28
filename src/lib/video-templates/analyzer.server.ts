/**
 * Серверный авторазбор референсного видео в 1-в-1 шаблон.
 * Первичный анализатор: GPT-6.3 Astra (мультимодальный разбор ключевых кадров + метаданных),
 * с каскадным резервом и детерминированным компилятором VisualBlueprint -> spec_json.
 * Не декодирует видео в памяти web-контейнера (защита от OOM при лимите 640 MB RAM).
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  TemplateInputFieldSchema,
  VisualBlueprintSchema,
  compileBlueprintToSpec,
  sanitizeTemplateCopy,
  slugifyTemplateTitle,
  type ReferenceAnalysisDraft,
  type ReferenceKeyframe,
  type TemplateInputField,
  type TemplateMode,
  type VisualBlueprint,
} from "./dynamic";

export const AnalyzeReferenceInputSchema = z.object({
  source_video_path: z.string().max(500).optional().nullable(),
  source_video_url: z.string().url().max(2000).optional().nullable(),
  preview_data_url: z.string().max(600_000).optional().nullable(),
  keyframes: z
    .array(
      z.object({
        time_sec: z.number().min(0).max(600),
        data_url: z.string().max(400_000),
      }),
    )
    .max(8)
    .default([]),
  metadata: z
    .object({
      duration_sec: z.number().min(1).max(300).default(10),
      width: z.number().int().min(160).max(3840).default(1080),
      height: z.number().int().min(160).max(3840).default(1920),
      fps: z.number().min(15).max(60).default(30),
    })
    .default({ duration_sec: 10, width: 1080, height: 1920, fps: 30 }),
  hint: z.string().max(600).optional().default(""),
  preferred_mode: z.enum(["auto", "video_montage", "photo_to_video_montage"]).default("auto"),
});

export type AnalyzeReferenceInput = z.infer<typeof AnalyzeReferenceInputSchema>;

const RawLlmOutputSchema = z.object({
  title_ru: z.string().min(2).max(120),
  title_en: z.string().min(2).max(120),
  description_ru: z.string().max(500).default(""),
  description_en: z.string().max(500).default(""),
  category: z.string().max(40).default("viral"),
  mode: z.enum(["video_montage", "photo_to_video_montage"]).default("photo_to_video_montage"),
  credits_cost: z.number().int().min(5).max(200).default(20),
  ai_prompt_template: z.string().max(3500).default(""),
  input_schema_json: z.array(TemplateInputFieldSchema).max(10).default([]),
  visual_blueprint: VisualBlueprintSchema,
});

const ANALYZER_SYSTEM_PROMPT = `You are a senior visual director and video template architect.
Analyze the provided reference video keyframes and technical metadata to produce an EXACT 1-to-1 reproduction blueprint (NOT "loosely inspired", but exact framing, camera angle, focal length, lighting, color palette, color grade, cut timings, transitions, and typography).

Return STRICT JSON only (no markdown fences, no commentary) matching this exact structure:
{
  "title_ru": "Короткое понятное название на русском (короткий дефис '-')",
  "title_en": "Short clear title in English",
  "description_ru": "1-2 предложения на русском без англицизмов и без длинных тире",
  "description_en": "1-2 sentences in English",
  "category": "viral",
  "mode": "photo_to_video_montage" | "video_montage",
  "credits_cost": 15..35,
  "ai_prompt_template": "Ultra-detailed English visual prompt reproducing exact shot scale, lens, camera angle, camera motion, lighting direction/quality, background, atmosphere, color grading, and subject action from the reference. Must preserve user face/identity 1-to-1 from uploaded photo and forbid any burned-in text or watermarks.",
  "input_schema_json": [
    {
      "key": "hook_text",
      "type": "text",
      "label_ru": "Заголовок в начале",
      "label_en": "Intro headline",
      "placeholder_ru": "Например: Главный секрет...",
      "placeholder_en": "e.g. The main secret...",
      "default_ru": "",
      "default_en": "",
      "required": false,
      "max_length": 120
    }
  ],
  "visual_blueprint": {
    "aspect": "9:16" | "16:9" | "1:1",
    "fps": 30,
    "duration_sec": 10,
    "location": "Exact scene setting & background",
    "atmosphere": "Exact mood & atmosphere",
    "palette_hex": ["#111111", "#FFFFFF"],
    "color_grade": "Exact contrast, saturation, color temperature, shadows/highlights",
    "lighting": { "key_direction": "front_left", "quality": "soft" | "hard" | "mixed", "practicals": ["warm lamp"] },
    "typography": {
      "style": "word_pop" | "karaoke_box" | "clean_bold" | "type_on",
      "font_family": "Noto Sans",
      "weight": 800,
      "size_px": 82,
      "case": "upper" | "lower" | "none",
      "base_hex": "#FFFFFF",
      "active_hex": "#FFE14D",
      "stroke_hex": "#000000",
      "stroke_px": 6,
      "anchor": "below_chin" | "lower_third" | "center",
      "y_pct": 68
    },
    "scenes": [
      {
        "id": "scene_1",
        "start_sec": 0,
        "end_sec": 3.5,
        "shot_scale": "ecu" | "cu" | "mcu" | "ms" | "mls" | "ws",
        "angle": "eye" | "low" | "high" | "overhead",
        "focal_mm": 35,
        "camera_move": "static" | "punch_in" | "pan" | "handheld" | "whip_pan",
        "punch_in": 1.06,
        "pan_x": 0,
        "pan_y": 0,
        "transition_out": "hard_cut" | "dissolve" | "wipe" | "blur_flash" | "flash",
        "transition_frames": 0,
        "subject_action": "Exact action & posture",
        "lighting_note": "Key lighting cue"
      }
    ],
    "audio_rhythm": { "trim_pauses": true, "music_gain_db": -22, "has_hit_accents": true }
  }
}

Rules:
- For Russian fields: 100% Russian, informal "ты", only short dash "-", NO English buzzwords (no Preset, Prompt, Hook, SFX, Mode, Draft).
- Never mention any third-party AI model or service names.
- If the reference relies on a cinematic scene/style where a user can swap themselves via a single photo, choose "photo_to_video_montage" (credits_cost 25). If it is a talking-head montage edit best applied to user video, choose "video_montage" (credits_cost 15).`;

function inferAspect(width: number, height: number): "9:16" | "16:9" | "1:1" {
  if (width > height * 1.15) return "16:9";
  if (height > width * 1.15) return "9:16";
  return "1:1";
}

function buildFallbackDraft(input: AnalyzeReferenceInput): ReferenceAnalysisDraft {
  const dur = Math.max(4, Math.min(90, Math.round(input.metadata.duration_sec || 10)));
  const aspect = inferAspect(input.metadata.width, input.metadata.height);
  const mode: TemplateMode =
    input.preferred_mode === "video_montage" ? "video_montage" : "photo_to_video_montage";

  const s1 = Number((dur * 0.35).toFixed(2));
  const s2 = Number((dur * 0.7).toFixed(2));

  const blueprint: VisualBlueprint = VisualBlueprintSchema.parse({
    aspect,
    fps: Math.max(24, Math.min(60, Math.round(input.metadata.fps || 30))),
    duration_sec: dur,
    location: input.hint ? sanitizeTemplateCopy(input.hint).slice(0, 200) : "Стильная контрастная локация с акцентом на герое",
    atmosphere: "Динамичная, кинематографичная, высокая чёткость и контраст",
    palette_hex: ["#121212", "#F5F5F5", "#FFE14D"],
    color_grade: "Чистый контрастный киноцвет, мягкие тени, естественный тон кожи",
    lighting: { key_direction: "front_45", quality: "soft", practicals: [] },
    typography: {
      style: "word_pop",
      font_family: "Noto Sans",
      weight: 800,
      size_px: 84,
      case: "upper",
      base_hex: "#FFFFFF",
      active_hex: "#FFE14D",
      stroke_hex: "#000000",
      stroke_px: 6,
      anchor: "below_chin",
      y_pct: 68,
    },
    scenes: [
      {
        id: "scene_1",
        start_sec: 0,
        end_sec: s1,
        shot_scale: "mcu",
        angle: "eye",
        focal_mm: 35,
        camera_move: "punch_in",
        punch_in: 1.06,
        pan_x: 0,
        pan_y: 0,
        transition_out: "flash",
        transition_frames: 6,
        subject_action: "Уверенный взгляд в камеру, плавное естественное движение",
        lighting_note: "Мягкий ключевой свет спереди-сбоку",
      },
      {
        id: "scene_2",
        start_sec: s1,
        end_sec: s2,
        shot_scale: "cu",
        angle: "eye",
        focal_mm: 50,
        camera_move: "punch_in",
        punch_in: 1.1,
        pan_x: 0,
        pan_y: -0.02,
        transition_out: "hard_cut",
        transition_frames: 0,
        subject_action: "Акцент на эмоции и жесте в такт фразе",
        lighting_note: "Контровой акцент и глубина фона",
      },
      {
        id: "scene_3",
        start_sec: s2,
        end_sec: dur,
        shot_scale: "ms",
        angle: "eye",
        focal_mm: 35,
        camera_move: "static",
        punch_in: 1.03,
        pan_x: 0,
        pan_y: 0,
        transition_out: "hard_cut",
        transition_frames: 0,
        subject_action: "Финальный кадр с уверенной подачей",
        lighting_note: "Ровный сбалансированный свет",
      },
    ],
    audio_rhythm: { trim_pauses: true, music_gain_db: -22, has_hit_accents: true },
  });

  const titleRu = input.hint
    ? sanitizeTemplateCopy(input.hint).slice(0, 64)
    : mode === "photo_to_video_montage"
      ? "Кино-шаблон по референсу"
      : "Динамичный монтаж по референсу";
  const titleEn = mode === "photo_to_video_montage" ? "Reference Photo Template" : "Reference Video Edit";
  const slug = slugifyTemplateTitle(titleRu, randomUUID().slice(0, 6));

  const inputSchema: TemplateInputField[] = [
    {
      key: "hook_text",
      type: "text",
      label_ru: "Заголовок в начале (необязательно)",
      label_en: "Intro headline (optional)",
      placeholder_ru: "Короткая цепляющая фраза",
      placeholder_en: "Short opening phrase",
      default_ru: "",
      default_en: "",
      required: false,
      max_length: 120,
    },
  ];

  const specJson = compileBlueprintToSpec(blueprint, {
    templateId: slug,
    name: titleRu,
    description: "Шаблон на основе референсного видео с точными склейками и титрами.",
    category: "viral",
    inputFields: inputSchema,
  });

  return {
    slug,
    title_ru: titleRu,
    title_en: titleEn,
    description_ru:
      mode === "photo_to_video_montage"
        ? "Загрузи своё фото - ролик точно повторит кадр, свет, динамику камеры и титры референса."
        : "Загрузи своё видео - шаблон повторит ритм склеек, зум камеры, переходы и стиль титров.",
    description_en:
      mode === "photo_to_video_montage"
        ? "Upload your photo - the video reproduces the exact framing, lighting, camera motion and captions."
        : "Upload your video - applies the exact cut timing, camera motion, transitions and captions.",
    category: "viral",
    mode,
    credits_cost: mode === "photo_to_video_montage" ? 25 : 15,
    ai_prompt_template:
      "Cinematic 9:16 vertical video matching the reference framing, soft directional key lighting, clean contrast color grade, subtle 35mm-to-50mm push-in camera motion, natural realistic movement of the person from the uploaded photo, sharp focus on face, no text or watermarks.",
    input_schema_json: inputSchema,
    visual_blueprint_json: blueprint,
    spec_json: specJson,
    preview_url: null,
    source_video_url: input.source_video_url ?? null,
    reference_keyframes_json: [],
  };
}

/** Извлекает JSON-объект из ответа модели (поддерживает обёртку в markdown-блок). */
export function extractJsonFromLlmText(raw: string): unknown {
  const trimmed = String(raw ?? "").trim();
  const fenced = trimmed.match(/```(?:json)?s*([sS]*?)```/i);
  const candidate = fenced?.[1]?.trim() || trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end <= start) {
    throw new Error("No JSON object in analyzer output");
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

/**
 * Парсит и валидирует JSON от GPT-6.3 Astra, компилирует валидный spec_json.
 * Экспортируется для unit-тестов.
 */
export function parseAnalyzerResponseJson(
  rawText: string,
  input: AnalyzeReferenceInput,
): ReferenceAnalysisDraft {
  const parsedJson = extractJsonFromLlmText(rawText);
  const checked = RawLlmOutputSchema.parse(parsedJson);

  const mode: TemplateMode =
    input.preferred_mode === "auto" ? checked.mode : input.preferred_mode;
  const titleRu = sanitizeTemplateCopy(checked.title_ru);
  const titleEn = sanitizeTemplateCopy(checked.title_en);
  const descRu = sanitizeTemplateCopy(checked.description_ru);
  const descEn = sanitizeTemplateCopy(checked.description_en);
  const slug = slugifyTemplateTitle(titleRu, randomUUID().slice(0, 6));

  const cleanInputFields = checked.input_schema_json.map((f) => ({
    ...f,
    label_ru: sanitizeTemplateCopy(f.label_ru),
    label_en: sanitizeTemplateCopy(f.label_en),
    placeholder_ru: sanitizeTemplateCopy(f.placeholder_ru),
    placeholder_en: sanitizeTemplateCopy(f.placeholder_en),
    default_ru: sanitizeTemplateCopy(f.default_ru),
    default_en: sanitizeTemplateCopy(f.default_en),
  }));

  const specJson = compileBlueprintToSpec(checked.visual_blueprint, {
    templateId: slug,
    name: titleRu,
    description: descRu,
    category: checked.category || "viral",
    inputFields: cleanInputFields,
  });

  return {
    slug,
    title_ru: titleRu,
    title_en: titleEn,
    description_ru: descRu,
    description_en: descEn,
    category: checked.category || "viral",
    mode,
    credits_cost: checked.credits_cost,
    ai_prompt_template: sanitizeTemplateCopy(checked.ai_prompt_template),
    input_schema_json: cleanInputFields,
    visual_blueprint_json: checked.visual_blueprint,
    spec_json: specJson,
    preview_url: null,
    source_video_url: input.source_video_url ?? null,
    reference_keyframes_json: [],
  };
}

function extractResponseApiText(payload: any): string {
  if (!payload || typeof payload !== "object") return "";
  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text;
  }
  const outputs = Array.isArray(payload.output) ? payload.output : [];
  const chunks: string[] = [];
  for (const item of outputs) {
    const content = Array.isArray(item?.content) ? item.content : [];
    for (const c of content) {
      if (typeof c?.text === "string") chunks.push(c.text);
    }
  }
  if (chunks.length > 0) return chunks.join("\n");
  const choice = payload.choices?.[0]?.message?.content;
  if (typeof choice === "string") return choice;
  return "";
}

async function callResponsesEndpoint(
  url: string,
  apiKey: string,
  model: string,
  userText: string,
  keyframes: { time_sec: number; data_url: string }[],
  timeoutMs = 55_000,
): Promise<string> {
  const content: Array<Record<string, unknown>> = [{ type: "input_text", text: userText }];
  for (const kf of keyframes.slice(0, 6)) {
    if (kf.data_url.startsWith("data:image/")) {
      content.push({
        type: "input_image",
        image_url: kf.data_url,
      });
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        instructions: ANALYZER_SYSTEM_PROMPT,
        input: [{ role: "user", content }],
        max_output_tokens: 3500,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`analyzer http ${res.status}`);
    }
    const json = await res.json();
    const text = extractResponseApiText(json);
    if (!text.trim()) throw new Error("empty analyzer response");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function uploadDataUrlToStorage(
  userId: string,
  dataUrl: string,
  prefix: string,
): Promise<{ path: string; signedUrl: string } | null> {
  const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  if (!match) return null;
  const mime = match[1]!.toLowerCase();
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  const bytes = Buffer.from(match[2]!, "base64");
  if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) return null;

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const objectPath = `${userId}/video-template-refs/${prefix}-${randomUUID()}.${ext}`;
  const { error } = await supabaseAdmin.storage
    .from("reel-source-videos")
    .upload(objectPath, bytes, { contentType: mime, upsert: true });
  if (error) return null;

  const { data: signed } = await supabaseAdmin.storage
    .from("reel-source-videos")
    .createSignedUrl(objectPath, 7 * 86_400);

  let url = signed?.signedUrl ?? "";
  const browserBase = import.meta.env["VITE_SUPABASE_URL"];
  if (url && browserBase) {
    try {
      const u = new URL(url);
      const b = new URL(browserBase);
      u.protocol = b.protocol;
      u.host = b.host;
      url = u.toString();
    } catch {
      // keep original
    }
  }
  return { path: objectPath, signedUrl: url };
}

/**
 * Основная точка входа авторазбора референсного видео.
 * 1. Пробует GPT-6.3 Astra через Kie.ai Codex Responses API (KIE_API_KEY).
 * 2. При ошибке/нехватке баланса - резервный вызов через OpenAI Responses API (OPENAI_API_KEY).
 * 3. При отсутствии OpenAI - резервный вызов через xAI Responses API (OKI_XAI_API_KEY).
 * 4. При полной недоступности сети - детерминированный fallback-черновик, чтобы UI никогда не падал.
 */
export async function analyzeReferenceVideo(
  userId: string,
  rawInput: unknown,
): Promise<{ ok: true; draft: ReferenceAnalysisDraft } | { ok: false; status: number; error: string }> {
  const parsed = AnalyzeReferenceInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, status: 400, error: "Проверь исходные данные референсного видео" };
  }
  const input = parsed.data;

  const aspect = inferAspect(input.metadata.width, input.metadata.height);
  const frameNotes = input.keyframes
    .map((k, i) => `Frame ${i + 1}: t=${k.time_sec.toFixed(2)}s`)
    .join(", ");

  const userText = [
    `Reference video metadata: duration=${input.metadata.duration_sec.toFixed(1)}s, resolution=${input.metadata.width}x${input.metadata.height} (${aspect}), fps=${input.metadata.fps}.`,
    frameNotes ? `Attached keyframes: ${frameNotes}.` : "No keyframes attached - infer structure from metadata and hint.",
    input.source_video_url ? `Source URL: ${input.source_video_url}` : "",
    input.hint ? `Author note: ${input.hint}` : "",
    input.preferred_mode !== "auto" ? `Preferred mode: ${input.preferred_mode}.` : "",
    "Produce the exact 1-to-1 VisualBlueprint + JSON template.",
  ]
    .filter(Boolean)
    .join("\n");

  const kieKey = process.env["KIE_API_KEY"]?.trim();
  const openaiKey = process.env["OPENAI_API_KEY"]?.trim();
  const xaiKey = process.env["OKI_XAI_API_KEY"]?.trim();

  const attempts: Array<{ url: string; key: string; model: string }> = [];
  if (kieKey) {
    attempts.push({
      url: "https://api.kie.ai/codex/v1/responses",
      key: kieKey,
      model: "gpt-6-3-astra",
    });
  }
  if (openaiKey) {
    attempts.push({
      url: "https://api.openai.com/v1/responses",
      key: openaiKey,
      model: process.env["OPENAI_VISION_MODEL"]?.trim() || "gpt-4o",
    });
  }
  if (xaiKey) {
    attempts.push({
      url: "https://api.x.ai/v1/responses",
      key: xaiKey,
      model: "grok-4-fast-non-reasoning",
    });
  }

  let draft: ReferenceAnalysisDraft | null = null;
  for (const attempt of attempts) {
    try {
      const rawText = await callResponsesEndpoint(
        attempt.url,
        attempt.key,
        attempt.model,
        userText,
        input.keyframes,
      );
      draft = parseAnalyzerResponseJson(rawText, input);
      break;
    } catch {
      // Переходим к следующему резервному маршруту
    }
  }

  if (!draft) {
    draft = buildFallbackDraft(input);
  }

  // Сохраняем обложку и ключевой референсный кадр в storage (без хранения base64 в БД)
  try {
    const previewSource = input.preview_data_url || input.keyframes[0]?.data_url || null;
    if (previewSource) {
      const uploadedPreview = await uploadDataUrlToStorage(userId, previewSource, "preview");
      if (uploadedPreview) {
        draft.preview_url = uploadedPreview.signedUrl || null;
      }
    }

    const storedKeyframes: ReferenceKeyframe[] = [];
    for (let i = 0; i < Math.min(3, input.keyframes.length); i++) {
      const kf = input.keyframes[i]!;
      const up = await uploadDataUrlToStorage(userId, kf.data_url, `kf-${i + 1}`);
      if (up) {
        storedKeyframes.push({
          time_sec: kf.time_sec,
          storage_path: up.path,
          url: up.signedUrl || undefined,
        });
      }
    }
    draft.reference_keyframes_json = storedKeyframes;
  } catch {
    // Превью необязательно для сохранения шаблона
  }

  return { ok: true, draft };
}
