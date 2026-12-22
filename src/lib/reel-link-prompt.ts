/**
 * «Повторить ролик по ссылке» (MVP): чистые типы, валидация URL Instagram Reels,
 * JSON-схемы и помощники для двух режимов генерации с лицом (без сети и БД).
 */

export type ReelAnalysisStage =
  | "idle"
  | "downloading"
  | "analyzing"
  | "prompting"
  | "ready"
  | "error";

export type FaceGenerationMode = "cinematic" | "talking_head";

export type TalkingHeadProvider = "kling-avatar" | "heygen";

export type CinematicVideoModelId =
  | "seedance-2-fast"
  | "seedance-2-pro"
  | "seedance-2-5"
  | "happywan"
  | "happywan-prime"
  | "seedance-2-6";

export type StartFrameModelId = "nano-banana-pro" | "nano-banana-2" | "gpt-image-2";

export const CINEMATIC_VIDEO_MODELS: readonly { id: CinematicVideoModelId; name: string; hint: string }[] = [
  { id: "seedance-2-fast", name: "Seedance 2.0 Fast", hint: "Быстрый черновик, 4-15 с" },
  { id: "seedance-2-pro", name: "Seedance 2.0 Pro", hint: "Киношный кадр и движение, 4-15 с" },
  { id: "seedance-2-5", name: "Seedance 2.5", hint: "Плавные длинные сцены, до 30 с" },
  { id: "happywan", name: "HappyWan", hint: "Универсальное видео, 720p/1080p" },
  { id: "happywan-prime", name: "HappyWan Prime", hint: "Максимальная детализация, до 4K" },
  { id: "seedance-2-6", name: "Seedance 2.6", hint: "4K, ключевые кадры и референсы, до 30 с" },
] as const;

export const START_FRAME_MODELS: readonly { id: StartFrameModelId; name: string }[] = [
  { id: "nano-banana-pro", name: "Nano Banana Pro" },
  { id: "nano-banana-2", name: "Nano Banana 2" },
] as const;

export const MAX_REEL_DURATION_SEC = 90;
export const MAX_MP4_UPLOAD_BYTES = 45 * 1024 * 1024;

export type ReelScene = {
  index: number;
  startSec: number;
  endSec: number;
  shotType: string;
  cameraMotion: string;
  lighting: string;
  colorPalette: string;
  action: string;
};

export type ReelVisionAnalysis = {
  scenes: ReelScene[];
  visualStyle: string;
  cameraMotion: string;
  pacing: string;
  hook: string;
  storyArc: string;
  recommendedMode: FaceGenerationMode;
  hasFace: boolean;
  durationSec: number;
  caption: string;
};

export type ReelPromptResult = {
  prompt: string;
  adaptedScript: string;
  targetModel: CinematicVideoModelId;
  recommendedMode: FaceGenerationMode;
  analysis: ReelVisionAnalysis;
  transcript: string;
  visionModel: string;
  promptModel: string;
  source: "embed" | "yt-dlp" | "upload";
};

export type ParsedInstagramReelUrl =
  | { ok: true; code: string; kind: "reel" | "post"; canonicalUrl: string }
  | { ok: false; error: "empty" | "invalid_url" };

const IG_REEL_URL_RE =
  /^https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:reel|reels|p)\/([A-Za-z0-9_-]{5,40})(?:\/|\?|$)/i;

/** Валидация и нормализация ссылки на Instagram Reels или пост с видео. */
export function parseInstagramReelUrl(raw: string): ParsedInstagramReelUrl {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return { ok: false, error: "empty" };
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : "https://" + trimmed;
  const match = IG_REEL_URL_RE.exec(normalized);
  if (!match || !match[1]) return { ok: false, error: "invalid_url" };
  const code = match[1];
  const kind: "reel" | "post" = /\/p\//i.test(normalized) ? "post" : "reel";
  return {
    ok: true,
    code,
    kind,
    canonicalUrl: "https://www.instagram.com/" + (kind === "post" ? "p" : "reel") + "/" + code + "/",
  };
}

/** Строгая JSON-схема ответа vision-анализа (OpenAI Responses API, gpt-6.3-astra). */
export const REEL_VISION_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: [
    "scenes",
    "visualStyle",
    "cameraMotion",
    "pacing",
    "hook",
    "storyArc",
    "recommendedMode",
    "hasFace",
  ],
  properties: {
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "index",
          "startSec",
          "endSec",
          "shotType",
          "cameraMotion",
          "lighting",
          "colorPalette",
          "action",
        ],
        properties: {
          index: { type: "number" },
          startSec: { type: "number" },
          endSec: { type: "number" },
          shotType: { type: "string" },
          cameraMotion: { type: "string" },
          lighting: { type: "string" },
          colorPalette: { type: "string" },
          action: { type: "string" },
        },
      },
    },
    visualStyle: { type: "string" },
    cameraMotion: { type: "string" },
    pacing: { type: "string" },
    hook: { type: "string" },
    storyArc: { type: "string" },
    recommendedMode: { type: "string", enum: ["talking_head", "cinematic"] },
    hasFace: { type: "boolean" },
  },
};

/** Строгая JSON-схема генерации итогового промпта (текущая текстовая модель). */
export const REEL_PROMPT_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["prompt", "adaptedScript"],
  properties: {
    prompt: { type: "string" },
    adaptedScript: { type: "string" },
  },
};

function cleanShortDashes(text: string): string {
  return String(text ?? "")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

/** Безопасная нормализация JSON-разбора из vision-модели. */
export function normalizeVisionAnalysis(
  raw: unknown,
  meta: { durationSec: number; caption?: string; detectedFace?: boolean },
): ReelVisionAnalysis {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawScenes = Array.isArray(obj["scenes"]) ? obj["scenes"] : [];
  const scenes: ReelScene[] = rawScenes.slice(0, 12).map((s, idx) => {
    const item = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
    const startSec = Number(item["startSec"]);
    const endSec = Number(item["endSec"]);
    return {
      index: idx + 1,
      startSec: Number.isFinite(startSec) && startSec >= 0 ? Math.round(startSec * 10) / 10 : idx * 2,
      endSec: Number.isFinite(endSec) && endSec > 0 ? Math.round(endSec * 10) / 10 : (idx + 1) * 2,
      shotType: cleanShortDashes(String(item["shotType"] ?? "Средний план")),
      cameraMotion: cleanShortDashes(String(item["cameraMotion"] ?? "Плавное движение")),
      lighting: cleanShortDashes(String(item["lighting"] ?? "Мягкий естественный свет")),
      colorPalette: cleanShortDashes(String(item["colorPalette"] ?? "Контрастные тёмные и тёплые оттенки")),
      action: cleanShortDashes(String(item["action"] ?? "Основное действие в кадре")),
    };
  });

  const recommendedMode: FaceGenerationMode =
    obj["recommendedMode"] === "talking_head" ? "talking_head" : "cinematic";
  const hasFace =
    typeof obj["hasFace"] === "boolean" ? obj["hasFace"] : Boolean(meta.detectedFace);

  return {
    scenes,
    visualStyle: cleanShortDashes(String(obj["visualStyle"] ?? "Кинематографичный вертикальный кадр 9:16")),
    cameraMotion: cleanShortDashes(String(obj["cameraMotion"] ?? "Плавный наезд и динамичные склейки")),
    pacing: cleanShortDashes(String(obj["pacing"] ?? "Бодрый ритм, смена планов каждые 1.5-2.5 с")),
    hook: cleanShortDashes(String(obj["hook"] ?? "Визуальный захват внимания в первые 2 секунды")),
    storyArc: cleanShortDashes(String(obj["storyArc"] ?? "Завязка - раскрытие - финальный акцент")),
    recommendedMode,
    hasFace,
    durationSec: Math.max(1, Math.min(MAX_REEL_DURATION_SEC, Math.round(meta.durationSec || 10))),
    caption: cleanShortDashes(meta.caption ?? ""),
  };
}

/** Сборка промпта для стартового кадра с лицом пользователя (режим «Кино / lifestyle»). */
export function buildStartFramePrompt(videoPrompt: string, analysis: ReelVisionAnalysis): string {
  const firstScene = analysis.scenes[0];
  const parts = [
    "Photorealistic vertical 9:16 opening keyframe featuring the exact person from the reference face photo.",
    firstScene
      ? `Shot: ${firstScene.shotType}. Lighting: ${firstScene.lighting}. Colors: ${firstScene.colorPalette}. Action: ${firstScene.action}.`
      : "",
    `Visual style: ${analysis.visualStyle}.`,
    videoPrompt.slice(0, 600),
    "Natural skin texture, cinematic depth of field, no text overlays, no watermarks.",
  ].filter(Boolean);
  return parts.join(" ").slice(0, 1800);
}

/** Проверка корректности id видеомодели режима «Кино / lifestyle». */
export function normalizeCinematicModel(raw: unknown): CinematicVideoModelId {
  const found = CINEMATIC_VIDEO_MODELS.find((m) => m.id === raw);
  return found ? found.id : "seedance-2-pro";
}
