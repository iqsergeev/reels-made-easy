/**
 * Чистая логика раскадровки в чате OKI:
 *  - определение, когда показывать карточку «Создать раскадровку»;
 *  - константы моделей, стилей, форматов и расчёт цены в кредитах;
 *  - нормализация ответа ИИ на N сцен;
 *  - сборка промта и параметров видео из отмеченных кадров.
 */
import {
  CONTENT_MODELS,
  contentModel,
  contentUnitCost,
  defaultSettings,
  estimateCost,
  maxSlotItems,
  videoQualities,
  type ContentModel,
} from "./content-models";
import { CREDIT_COSTS } from "./credits";
import { sanitizeDashes } from "./hook-text";

export const STORYBOARD_FRAME_COUNTS = [12, 16, 20, 30] as const;
export type StoryboardFrameCount = (typeof STORYBOARD_FRAME_COUNTS)[number];

export const STORYBOARD_ASPECTS = ["9:16", "16:9"] as const;
export type StoryboardAspect = (typeof STORYBOARD_ASPECTS)[number];

export type StoryboardStyleId = "cinematic" | "commercial" | "documentary" | "noir" | "anime";

export type StoryboardStyleOption = {
  id: StoryboardStyleId;
  label: { ru: string; en: string };
  promptCue: string;
};

export const STORYBOARD_STYLES: readonly StoryboardStyleOption[] = [
  {
    id: "cinematic",
    label: { ru: "Кино", en: "Cinematic" },
    promptCue: "cinematic film still, 35mm lens, shallow depth of field, rich natural lighting, cohesive color grading",
  },
  {
    id: "commercial",
    label: { ru: "Реклама", en: "Commercial" },
    promptCue: "high-end commercial photography, crisp studio and location lighting, clean composition, sharp focus",
  },
  {
    id: "documentary",
    label: { ru: "Живая съёмка", en: "Live handheld" },
    promptCue: "authentic candid handheld film frame, realistic natural light, subtle film grain, true-to-life textures",
  },
  {
    id: "noir",
    label: { ru: "Нуар", en: "Noir" },
    promptCue: "moody neo-noir cinematography, dramatic chiaroscuro lighting, deep shadows, atmospheric contrast",
  },
  {
    id: "anime",
    label: { ru: "Анимация", en: "Animation" },
    promptCue: "stylized high-detail animated film frame, expressive lighting, clean cel-shaded cinema aesthetic",
  },
];

export function getStoryboardStyle(id: string | null | undefined): StoryboardStyleOption {
  return STORYBOARD_STYLES.find((s) => s.id === id) ?? STORYBOARD_STYLES[0]!;
}

/** Модель кадров по умолчанию: Nano Banana 2, 1K (5 кредитов за кадр). */
export const STORYBOARD_FRAME_MODEL_ID = "nano-banana-2";
export const STORYBOARD_FRAME_SIZE = "1K";
export const STORYBOARD_DEFAULT_VIDEO_MODEL_ID = "happywan";
export const STORYBOARD_SPLIT_COST = CREDIT_COSTS.okiAnswer;

export function storyboardFrameUnitCost(): number {
  return contentUnitCost(contentModel(STORYBOARD_FRAME_MODEL_ID), { size: STORYBOARD_FRAME_SIZE });
}

export function estimateStoryboardFramesCost(frameCount: number): number {
  return Math.max(1, Math.floor(frameCount)) * storyboardFrameUnitCost();
}

export function estimateStoryboardTotalCreateCost(frameCount: number): number {
  return STORYBOARD_SPLIT_COST + estimateStoryboardFramesCost(frameCount);
}

/** Видеомодели, поддерживающие мультиреференсы imageRefs, с HappyWan на первом месте. */
export function getStoryboardVideoModels(): ContentModel[] {
  const models = CONTENT_MODELS.filter(
    (m) => m.group === "video" && !m.later && (m.slots as readonly string[]).includes("imageRefs"),
  );
  const preferredOrder = [
    "happywan",
    "happywan-prime",
    "seedance-2-6",
    "seedance-2-5",
    "muse-video-2",
    "seedance-2-fast",
    "seedance-2-pro",
    "seedance-2-mini",
    "google-omni-flash",
  ];
  return models.sort((a, b) => {
    const ia = preferredOrder.indexOf(a.id);
    const ib = preferredOrder.indexOf(b.id);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
}

export function storyboardVideoDisplayName(model: ContentModel): string {
  if (model.id === "happywan") return "Happy One";
  if (model.id === "happywan-prime") return "Happy One Prime";
  return model.name;
}

export function storyboardVideoDurationPresets(model: ContentModel): number[] {
  const d = model.duration ?? { min: 4, max: 15, def: 6 };
  const candidates = [d.min, 4, 6, 10, 12, 15, 20, 30, 45, d.max];
  const unique = Array.from(new Set(candidates.filter((s) => s >= d.min && s <= d.max))).sort((a, b) => a - b);
  return unique.slice(0, 6);
}

export function estimateStoryboardVideoCost(modelId: string, duration: number, quality: string): number {
  const model = contentModel(modelId);
  const def = defaultSettings(model);
  const d = model.duration ?? { min: 4, max: 15, def: 6 };
  const clampedDuration = Math.round(Math.min(d.max, Math.max(d.min, duration)));
  const allowedQ = videoQualities(model);
  const vq = allowedQ.includes(quality) ? quality : def.videoQuality;
  return estimateCost(model, { ...def, duration: clampedDuration, videoQuality: vq, sound: true });
}

const EXPLICIT_STORYBOARD_RE = /раскадровк|storyboard|покадров/i;
const SCRIPT_INTENT_RE =
  /сценари[йяюе]|фильм|рекламнw*s+ролик|сюжет|короткометраж|видеоролик|мини-фильм|клип|films+script|ads+script|videos+script/i;
const CAROUSEL_ONLY_RE = /карусел|carousel|слайд/i;

/**
 * Показывать ли под ответом OKI карточку «Создать раскадровку».
 * Возвращает изначальный текст сценария для предзаполнения или null.
 */
export function detectOkiStoryboardScript(userPrompt: string, answerText: string): string | null {
  const user = (userPrompt ?? "").trim();
  const answer = (answerText ?? "").trim();
  if (!answer || answer.length < 40) return null;

  const hasExplicit = EXPLICIT_STORYBOARD_RE.test(user) || EXPLICIT_STORYBOARD_RE.test(answer);
  if (hasExplicit) {
    return sanitizeDashes(answer.length >= user.length ? answer : user).slice(0, 8000);
  }

  // Если пользователь просил карусель (без слова «раскадровка»), не дублируем карточку.
  if (CAROUSEL_ONLY_RE.test(user) && !SCRIPT_INTENT_RE.test(user)) return null;

  if (SCRIPT_INTENT_RE.test(user) && answer.length >= 140) {
    return sanitizeDashes(answer).slice(0, 8000);
  }

  return null;
}

export type ParsedStoryboardScene = {
  idx: number;
  sceneText: string;
  prompt: string;
};

export type ParsedStoryboardBreakdown = {
  title: string;
  characterDesc: string;
  scenes: ParsedStoryboardScene[];
};

/**
 * Нормализует JSON-разбивку сценария от ИИ строго до targetCount сцен.
 */
export function normalizeStoryboardBreakdown(
  raw: unknown,
  targetCount: number,
  fallbackScript: string,
): ParsedStoryboardBreakdown {
  const count = Math.min(50, Math.max(4, Math.floor(targetCount)));
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const title = sanitizeDashes(typeof obj["title"] === "string" ? obj["title"].trim() : "").slice(0, 120) || "Раскадровка";
  const characterDesc = sanitizeDashes(
    typeof obj["characterDesc"] === "string" ? obj["characterDesc"].trim() : "",
  ).slice(0, 400);

  const rawScenes = Array.isArray(obj["scenes"]) ? obj["scenes"] : [];
  const cleaned: ParsedStoryboardScene[] = [];

  for (const item of rawScenes) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const sceneText = sanitizeDashes(String(rec["sceneText"] ?? rec["scene"] ?? "").trim()).slice(0, 280);
    const prompt = sanitizeDashes(String(rec["prompt"] ?? "").trim()).slice(0, 1200);
    if (!sceneText && !prompt) continue;
    cleaned.push({
      idx: cleaned.length + 1,
      sceneText: sceneText || prompt.slice(0, 120),
      prompt: prompt || sceneText,
    });
    if (cleaned.length >= count) break;
  }

  if (cleaned.length === 0) {
    const snippet = sanitizeDashes(fallbackScript).replace(/s+/g, " ").trim().slice(0, 180) || "Сцена истории";
    for (let i = 1; i <= count; i++) {
      cleaned.push({
        idx: i,
        sceneText: `Кадр ${i}: ${snippet}`.slice(0, 220),
        prompt: `Frame ${i} of ${count}: ${snippet}`,
      });
    }
  } else {
    while (cleaned.length < count) {
      const last = cleaned[cleaned.length - 1]!;
      const nextIdx = cleaned.length + 1;
      cleaned.push({
        idx: nextIdx,
        sceneText: `Продолжение: ${last.sceneText}`.slice(0, 220),
        prompt: `Continuation shot (frame ${nextIdx}): ${last.prompt}`.slice(0, 1200),
      });
    }
  }

  return {
    title,
    characterDesc,
    scenes: cleaned.map((s, i) => ({ ...s, idx: i + 1 })),
  };
}

/** Собирает финальный промт кадра с учётом единого героя и выбранного стиля. */
export function buildStoryboardFramePrompt(input: {
  scenePrompt: string;
  characterDesc: string;
  styleId: string;
  hasCharacterRef: boolean;
}): string {
  const style = getStoryboardStyle(input.styleId);
  const parts: string[] = [];
  if (input.hasCharacterRef) {
    parts.push("Keep the exact same person/character appearance from the reference image.");
  }
  if (input.characterDesc.trim()) {
    parts.push(`Consistent character & look: ${input.characterDesc.trim()}.`);
  }
  parts.push(input.scenePrompt.trim());
  parts.push(`Visual style: ${style.promptCue}. No text, no captions, no watermarks.`);
  return sanitizeDashes(parts.filter(Boolean).join(" ")).slice(0, 4000);
}

export type StoryboardVideoFrameInput = {
  idx: number;
  sceneText: string;
  prompt: string;
  imageUrl: string;
};

export type StoryboardVideoPayloadResult =
  | {
      ok: true;
      modelId: string;
      duration: number;
      quality: string;
      aspect: string;
      prompt: string;
      imageUrls: string[];
      cost: number;
    }
  | {
      ok: false;
      error: "no_frames" | "too_many_frames" | "model_unavailable";
      maxFrames?: number;
    };

/**
 * Проверяет лимиты выбранной видеомодели и собирает промт + упорядоченный список кадров-референсов.
 */
export function buildStoryboardVideoPayload(input: {
  modelId: string;
  duration: number;
  quality: string;
  aspect: string;
  styleId: string;
  characterDesc: string;
  frames: StoryboardVideoFrameInput[];
  customPrompt?: string | undefined;
}): StoryboardVideoPayloadResult {
  const model = contentModel(input.modelId);
  if (model.group !== "video" || model.later || !(model.slots as readonly string[]).includes("imageRefs")) {
    return { ok: false, error: "model_unavailable" };
  }
  if (!input.frames.length) {
    return { ok: false, error: "no_frames" };
  }
  const maxFrames = maxSlotItems(model, "imageRefs");
  if (input.frames.length > maxFrames) {
    return { ok: false, error: "too_many_frames", maxFrames };
  }

  const d = model.duration ?? { min: 4, max: 15, def: 6 };
  const duration = Math.round(Math.min(d.max, Math.max(d.min, input.duration)));
  const allowedQ = videoQualities(model);
  const quality = allowedQ.includes(input.quality) ? input.quality : (allowedQ[0] ?? "720p");

  const sorted = [...input.frames].sort((a, b) => a.idx - b.idx);
  const stepSec = duration / sorted.length;
  const style = getStoryboardStyle(input.styleId);

  const lines: string[] = [
    `Create a cohesive seamless video following these ${sorted.length} storyboard reference frames strictly in order from start to finish.`,
    `Visual style: ${style.promptCue}.`,
  ];
  if (input.characterDesc.trim()) {
    lines.push(`Keep character consistent throughout: ${input.characterDesc.trim()}.`);
  }
  if (input.customPrompt?.trim()) {
    lines.push(`Direction: ${input.customPrompt.trim()}.`);
  }
  sorted.forEach((f, i) => {
    const t0 = (i * stepSec).toFixed(1).replace(/\.0$/, "");
    const t1 = ((i + 1) * stepSec).toFixed(1).replace(/\.0$/, "");
    const desc = (f.sceneText || f.prompt).replace(/\s+/g, " ").trim().slice(0, 140);
    lines.push(`Frame ${i + 1} (${t0}s-${t1}s): ${desc}`);
  });

  const prompt = sanitizeDashes(lines.join("\n")).slice(0, model.promptMaxChars);
  const cost = estimateStoryboardVideoCost(model.id, duration, quality);

  return {
    ok: true,
    modelId: model.id,
    duration,
    quality,
    aspect: input.aspect,
    prompt,
    imageUrls: sorted.map((f) => f.imageUrl),
    cost,
  };
}
