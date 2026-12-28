import {
  calculateTotalClientCredits,
  resolveBestOffer,
} from "./providers/generation-pricing";
import type { ProviderId } from "./providers/types";
/**
 * «Мой контент» (1.367): каталог моделей генерации в порядке, как в образце.
 * Реальная генерация (1.400, kie-client.server.ts): у каждой модели свой id у провайдера.
 * Цена - только оценка для показа, баланса и списаний в продукте нет.
 */

export type ContentModelGroup = "image" | "video" | "avatar";
export type ContentSlot =
  | "refs"
  | "firstFrame"
  | "lastFrame"
  | "imageRefs"
  | "videoRefs"
  | "audioRefs"
  | "speaker"
  | "speech";
export type ImageQuality = "low" | "medium" | "high";

export type ContentModel = {
  id: string;
  name: string;
  group: ContentModelGroup;
  /** Ключ описания в словаре: t.myContent.modelDesc[id]. */
  slots: readonly ContentSlot[];
  /** Максимум файлов в каждом слоте по реальным лимитам модели (по умолчанию 1). */
  slotLimits?: Partial<Record<ContentSlot, number>>;
  /** Картинки: размеры 1K/2K/4K. */
  sizes?: readonly string[];
  /** GPT Image 2: чип качества первым. */
  quality?: boolean;
  /** Видео: длительность, секунды. */
  duration?: { min: number; max: number; def: number };
  /** Видео: какие соотношения сторон умеет модель (по умолчанию VIDEO_ASPECTS). */
  aspects?: readonly string[];
  /** Видео: какие разрешения умеет модель (по умолчанию VIDEO_QUALITIES). */
  videoQualities?: readonly string[];
  /** Видео: звук встроенный, отдельного переключателя вкл/выкл нет. */
  builtInSound?: boolean;
  /** Видео: первый/последний кадр взаимоисключающие с референсами (картинки, видео, аудио). */
  framesExclusiveWithRefs?: boolean;
  /** Максимальная длина промпта (символов), которую безопасно принимает модель. */
  promptMaxChars: number;
  /** «Подключим позже»: выбрать можно, сгенерировать нельзя (у провайдера нет такой модели). */
  later?: boolean;
};

/** Верхний потолок длины промпта на сервере (совпадает с максимумом моделей). */
export const MAX_PROMPT_CHARS = 32_000;

export const IMAGE_ASPECTS = ["4:5", "2:3", "3:4", "16:9", "9:16", "1:1"] as const;
export const VIDEO_ASPECTS = ["9:16", "16:9", "1:1"] as const;
export const VIDEO_QUALITIES = ["720p", "1080p", "4K"] as const;
export const IMAGE_QUALITIES: readonly ImageQuality[] = ["low", "medium", "high"];
export const COUNT_OPTIONS = [1, 2, 3, 4] as const;

const MULTI_REF_VIDEO_SLOTS: readonly ContentSlot[] = ["firstFrame", "lastFrame", "imageRefs", "videoRefs", "audioRefs"];
const HAPPYWAN_LIMITS: Partial<Record<ContentSlot, number>> = { firstFrame: 1, lastFrame: 1, imageRefs: 50, videoRefs: 10, audioRefs: 10 };
const SEEDANCE_2_LIMITS: Partial<Record<ContentSlot, number>> = { firstFrame: 1, lastFrame: 1, imageRefs: 9, videoRefs: 3, audioRefs: 3 };
const SEEDANCE_LARGE_LIMITS: Partial<Record<ContentSlot, number>> = { firstFrame: 1, lastFrame: 1, imageRefs: 30, videoRefs: 10, audioRefs: 10 };
const MUSE_LIMITS: Partial<Record<ContentSlot, number>> = { firstFrame: 1, imageRefs: 20, videoRefs: 5, audioRefs: 5 };
const OMNI_LIMITS: Partial<Record<ContentSlot, number>> = { firstFrame: 1, imageRefs: 6 };

export const CONTENT_MODELS: readonly ContentModel[] = [
  { id: "gpt-image-2", name: "GPT Image 2", group: "image", slots: ["refs"], slotLimits: { refs: 16 }, sizes: ["1K", "2K", "4K"], promptMaxChars: 10_000 },
  { id: "nano-banana-2-lite", name: "Nano Banana 2 Lite", group: "image", slots: ["refs"], slotLimits: { refs: 10 }, sizes: ["1K"], promptMaxChars: 10_000 },
  { id: "nano-banana-2", name: "Nano Banana 2", group: "image", slots: ["refs"], slotLimits: { refs: 10 }, sizes: ["1K", "2K", "4K"], promptMaxChars: 20_000 },
  { id: "nano-banana-pro", name: "Nano Banana Pro", group: "image", slots: ["refs"], slotLimits: { refs: 8 }, sizes: ["1K", "2K", "4K"], promptMaxChars: 20_000 },
  { id: "muse-image-2", name: "Muse Image 2.0", group: "image", slots: ["refs"], slotLimits: { refs: 10 }, sizes: ["1K", "2K"], promptMaxChars: 32_000 },
  { id: "muse-video-2", name: "Muse Video 2.0", group: "video", slots: ["firstFrame", "imageRefs", "videoRefs", "audioRefs"], slotLimits: MUSE_LIMITS, duration: { min: 4, max: 30, def: 6 }, aspects: ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"], videoQualities: ["720p"], builtInSound: true, promptMaxChars: 32_000 },
  { id: "happywan", name: "HappyWan", group: "video", slots: MULTI_REF_VIDEO_SLOTS, slotLimits: HAPPYWAN_LIMITS, duration: { min: 2, max: 45, def: 6 }, aspects: ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"], videoQualities: ["480p", "720p", "1080p"], framesExclusiveWithRefs: true, promptMaxChars: 20_000 },
  { id: "happywan-prime", name: "HappyWan Prime", group: "video", slots: MULTI_REF_VIDEO_SLOTS, slotLimits: HAPPYWAN_LIMITS, duration: { min: 2, max: 45, def: 6 }, aspects: ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"], videoQualities: ["480p", "720p", "1080p", "4K"], framesExclusiveWithRefs: true, promptMaxChars: 20_000 },
  { id: "seedance-2-mini", name: "Seedance 2.0 Mini", group: "video", slots: MULTI_REF_VIDEO_SLOTS, slotLimits: SEEDANCE_2_LIMITS, duration: { min: 4, max: 15, def: 6 }, videoQualities: ["720p"], framesExclusiveWithRefs: true, promptMaxChars: 32_000 },
  { id: "seedance-2-fast", name: "Seedance 2.0 Fast", group: "video", slots: MULTI_REF_VIDEO_SLOTS, slotLimits: SEEDANCE_2_LIMITS, duration: { min: 4, max: 15, def: 6 }, videoQualities: ["720p"], framesExclusiveWithRefs: true, promptMaxChars: 32_000 },
  { id: "seedance-2-pro", name: "Seedance 2.0 Pro", group: "video", slots: MULTI_REF_VIDEO_SLOTS, slotLimits: SEEDANCE_2_LIMITS, duration: { min: 4, max: 15, def: 6 }, framesExclusiveWithRefs: true, promptMaxChars: 32_000 },
  { id: "seedance-2-5", name: "Seedance 2.5", group: "video", slots: MULTI_REF_VIDEO_SLOTS, slotLimits: SEEDANCE_LARGE_LIMITS, duration: { min: 4, max: 30, def: 6 }, videoQualities: ["720p", "1080p"], framesExclusiveWithRefs: true, promptMaxChars: 32_000 },
  { id: "google-omni-flash", name: "Google Omni Flash", group: "video", slots: ["firstFrame", "imageRefs"], slotLimits: OMNI_LIMITS, duration: { min: 4, max: 10, def: 6 }, aspects: ["9:16", "16:9"], videoQualities: ["720p"], builtInSound: true, framesExclusiveWithRefs: true, promptMaxChars: 10_000 },
  { id: "seedance-2-6", name: "Seedance 2.6", group: "video", slots: MULTI_REF_VIDEO_SLOTS, slotLimits: SEEDANCE_LARGE_LIMITS, duration: { min: 4, max: 30, def: 6 }, aspects: ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"], videoQualities: ["720p", "1080p", "4K"], framesExclusiveWithRefs: true, promptMaxChars: 20_480 },
  { id: "kling-avatar", name: "Kling Avatar", group: "avatar", slots: ["speaker", "speech"], promptMaxChars: 5_000 },
  { id: "heygen-avatar", name: "HeyGen Avatar", group: "avatar", slots: ["speaker", "speech"], promptMaxChars: 5_000, later: true },
];

export const DEFAULT_MODEL_ID = "muse-video-2";

export function contentModel(id: string | null | undefined): ContentModel {
  return CONTENT_MODELS.find((m) => m.id === id) ?? CONTENT_MODELS.find((m) => m.id === DEFAULT_MODEL_ID)!;
}

/** Максимум файлов в слоте для конкретной модели (единый источник правды для UI и бэкенда). */
export function maxSlotItems(model: ContentModel, slot: ContentSlot): number {
  return model.slotLimits?.[slot] ?? 1;
}

/** Истина, если в слот можно загрузить несколько файлов и менять их порядок. */
export function isMultiSlot(model: ContentModel, slot: ContentSlot): boolean {
  return maxSlotItems(model, slot) > 1;
}

export function isContentModelId(id: unknown): id is string {
  return typeof id === "string" && CONTENT_MODELS.some((m) => m.id === id);
}

/** Истина, если у модели кадры и референсы не совмещаются, а пользователь заполнил и то, и другое. */
export function hasFrameRefConflict(
  model: ContentModel,
  refs: Partial<Record<ContentSlot, readonly unknown[] | undefined>>,
): boolean {
  if (!model.framesExclusiveWithRefs) return false;
  const hasFrame = Boolean(refs.firstFrame?.length || refs.lastFrame?.length);
  const hasRefs = Boolean(refs.imageRefs?.length || refs.videoRefs?.length || refs.audioRefs?.length);
  return hasFrame && hasRefs;
}

export type GenerationSettings = {
  size: string;
  aspect: string;
  count: number;
  quality: ImageQuality;
  duration: number;
  videoQuality: string;
  sound: boolean;
  /** Аватар: длина речи в секундах (определяет сервер по аудио). */
  speechSeconds?: number;
  /** Видео: суммарная длина приложенных видео-референсов в секундах (сервер проверяет по файлам). */
  inputVideoSeconds?: number;
};

export function defaultSettings(model: ContentModel): GenerationSettings {
  if (model.group === "image")
    return { size: "1K", aspect: "4:5", count: 1, quality: "high", duration: 5, videoQuality: "720p", sound: false };
  if (model.group === "avatar")
    return { size: "1K", aspect: "9:16", count: 1, quality: "high", duration: 5, videoQuality: "1080p", sound: true };
  return { size: "1K", aspect: "9:16", count: 1, quality: "high", duration: model.duration?.def ?? 5, videoQuality: "720p", sound: true };
}

export function videoAspects(model: ContentModel): readonly string[] {
  return model.aspects ?? VIDEO_ASPECTS;
}

export function videoQualities(model: ContentModel): readonly string[] {
  return model.videoQualities ?? VIDEO_QUALITIES;
}

/** Настройки при смене модели: что подходит новой модели, оставляем. */
export function adaptSettings(prev: GenerationSettings, model: ContentModel): GenerationSettings {
  const base = defaultSettings(model);
  if (model.group === "image") {
    return {
      ...base,
      size: model.sizes?.includes(prev.size) ? prev.size : base.size,
      aspect: (IMAGE_ASPECTS as readonly string[]).includes(prev.aspect) ? prev.aspect : base.aspect,
      count: prev.count,
      quality: prev.quality,
    };
  }
  if (model.group === "video") {
    const d = model.duration ?? { min: 4, max: 15, def: 5 };
    return {
      ...base,
      aspect: videoAspects(model).includes(prev.aspect) ? prev.aspect : base.aspect,
      duration: Math.min(d.max, Math.max(d.min, prev.duration)),
      videoQuality: videoQualities(model).includes(prev.videoQuality) ? prev.videoQuality : base.videoQuality,
      sound: prev.sound,
    };
  }
  return base;
}

/**
 * Цена генерации в кредитах - 1 к 1 с ценой провайдера генерации в его кредитах
 * (публичный прайс провайдера, сверено 25.12.2026; Seedance - последний опубликованный прайс от 15.12 и 22.12.2026).
 * Картинки - за штуку, видео - за секунду готового ролика, аватар - за секунду речи.
 * Дробный итог округляем вверх до целого кредита.
 */
const IMAGE_PRICE: Record<string, Record<string, number>> = {
  "nano-banana-2-lite": { "1K": 4 },
  "nano-banana-2": { "1K": 8, "2K": 12, "4K": 18 },
  "nano-banana-pro": { "1K": 18, "2K": 18, "4K": 24 },
  "gpt-image-2": { "1K": 6, "2K": 10, "4K": 16 },
  // Muse Image 2.0: закупка $0.005 за картинку (1K и 2K одинаково) x 2.0 x курс 100 = 1 кредит.
  "muse-image-2": { "1K": 1, "2K": 1 },
};
/** Видео: кредиты за секунду по разрешению (без видео на входе). */
const VIDEO_PRICE_PER_SEC: Record<string, Record<string, number>> = {
  "muse-video-2": { "720p": 6 },
  "happywan": { "480p": 10, "720p": 20, "1080p": 40 },
  "happywan-prime": { "480p": 13.6, "720p": 28, "1080p": 56, "4K": 102 },
  "seedance-2-mini": { "720p": 8.2 },
  "seedance-2-fast": { "720p": 24.8 },
  "seedance-2-pro": { "720p": 41, "1080p": 102, "4K": 208 },
  "seedance-2-5": { "720p": 63, "1080p": 158 },
  "google-omni-flash": { "720p": 9 },
  "seedance-2-6": { "720p": 66.5, "1080p": 167.5, "4K": 267 },
};
/**
 * Видео-референсы. Как провайдер считает входное видео:
 *  - happywan: секунды входных видео + секунды готового ролика, по цене выходного разрешения;
 *  - happywan-prime: секунды входных видео по отдельной цене входного видео (по выходному разрешению) + готовый ролик;
 *  - seedance: при видео на входе цена за секунду ниже, но умножается на (вход + выход);
 *  - muse-video-2: референсы включены в цену, входное видео не добавляет стоимости.
 */
const HAPPYWAN_PRIME_INPUT_PER_SEC: Record<string, number> = { "480p": 8.16, "720p": 16.8, "1080p": 33.6, "4K": 62 };
const SEEDANCE_WITH_VIDEO_PER_SEC: Record<string, Record<string, number>> = {
  "seedance-2-mini": { "720p": 5 },
  "seedance-2-fast": { "720p": 15 },
  "seedance-2-pro": { "720p": 25, "1080p": 62, "4K": 128 },
  "seedance-2-5": { "720p": 38, "1080p": 95 },
  "seedance-2-6": { "720p": 40.5, "1080p": 100.5, "4K": 165.5 },
};

/** Модель тарифицирует длительность видео-референсов. */
export function billsInputVideo(model: ContentModel): boolean {
  return model.id === "happywan" || model.id === "happywan-prime" || model.id in SEEDANCE_WITH_VIDEO_PER_SEC;
}

/**
 * Видео-референсы, которые реально уходят провайдеру: у HappyWan и Seedance кадры и референсы
 * взаимоисключающие, при первом/последнем кадре референсы не отправляются.
 */
export function billedVideoRefs<T>(model: ContentModel, refs: { firstFrame?: readonly T[]; lastFrame?: readonly T[]; videoRefs?: readonly T[] }): T[] {
  if (!billsInputVideo(model)) return [];
  const list = [...(refs.videoRefs ?? [])].slice(0, maxSlotItems(model, "videoRefs"));
  if (!list.length) return [];
  const isHappyWan = model.id === "happywan" || model.id === "happywan-prime";
  if (isHappyWan && (refs.firstFrame?.length || refs.lastFrame?.length)) return [];
  if (!isHappyWan && refs.firstFrame?.length) return [];
  return list;
}

/** Kling Avatar Standard 720p: кредиты за секунду готового видео (= длина аудио). */
export const AVATAR_PRICE_PER_SEC = 10.1;
/** Если длину речи аватара определить не удалось, считаем по этой длине. */
export const AVATAR_FALLBACK_SECONDS = 30;

function ceilCredits(x: number): number {
  return Math.max(1, Math.ceil(x - 1e-9));
}

/** Разрешение, которое реально уходит провайдеру: GPT Image 2 не умеет 2K в 4:5, такая картинка делается в 1K. */
export function effectiveImageSize(model: ContentModel, size: string, aspect: string): string {
  if (model.id === "gpt-image-2" && size === "2K" && aspect === "4:5") return "1K";
  return size;
}

export function estimateCost(model: ContentModel, s: GenerationSettings): number {
  if (model.group === "avatar") {
    const seconds = s.speechSeconds && s.speechSeconds > 0 ? s.speechSeconds : AVATAR_FALLBACK_SECONDS;
    return ceilCredits(AVATAR_PRICE_PER_SEC * seconds);
  }
  if (model.group === "image") {
    const table = IMAGE_PRICE[model.id] ?? IMAGE_PRICE["nano-banana-2"]!;
    const size = effectiveImageSize(model, s.size, s.aspect);
    const price = table[size] ?? table["1K"] ?? 8;
    return ceilCredits(price) * Math.max(1, s.count);
  }
  const table = VIDEO_PRICE_PER_SEC[model.id] ?? { "720p": 20 };
  const perSec = table[s.videoQuality] ?? table["720p"] ?? Object.values(table)[0]!;
  const input = billsInputVideo(model) && s.inputVideoSeconds && s.inputVideoSeconds > 0 ? s.inputVideoSeconds : 0;
  if (input > 0) {
    if (model.id === "happywan-prime") {
      const inRate = HAPPYWAN_PRIME_INPUT_PER_SEC[s.videoQuality] ?? HAPPYWAN_PRIME_INPUT_PER_SEC["720p"]!;
      return ceilCredits(perSec * s.duration + inRate * input);
    }
    if (model.id === "happywan") return ceilCredits(perSec * (s.duration + input));
    const withVideo = SEEDANCE_WITH_VIDEO_PER_SEC[model.id]!;
    const rate = withVideo[s.videoQuality] ?? withVideo["720p"] ?? perSec;
    return ceilCredits(rate * (s.duration + input));
  }
  return ceilCredits(perSec * s.duration);
}

/** Собрать валидные настройки генерации из серверного словаря params (фолбэк - defaultSettings). */
export function settingsFromParams(model: ContentModel, params: Record<string, unknown>): GenerationSettings {
  const def = defaultSettings(model);
  const rawSize = typeof params["size"] === "string" ? params["size"] : "";
  const size = rawSize && (!model.sizes || model.sizes.includes(rawSize)) ? rawSize : def.size;
  const aspect = typeof params["aspect"] === "string" && params["aspect"] ? (params["aspect"] as string) : def.aspect;
  const rawQuality = params["quality"];
  const quality: ImageQuality =
    model.quality && (rawQuality === "low" || rawQuality === "medium" || rawQuality === "high")
      ? rawQuality
      : def.quality;
  const allowedVQ = model.videoQualities ?? VIDEO_QUALITIES;
  const videoQuality =
    typeof rawQuality === "string" && (allowedVQ as readonly string[]).includes(rawQuality)
      ? rawQuality
      : def.videoQuality;
  const rawDuration = Number(params["duration"]);
  const duration =
    Number.isFinite(rawDuration) && rawDuration > 0
      ? model.duration
        ? Math.min(model.duration.max, Math.max(model.duration.min, Math.round(rawDuration)))
        : Math.round(rawDuration)
      : def.duration;
  const sound = typeof params["sound"] === "boolean" ? params["sound"] : def.sound;
  const rawCount = Number(params["count"]);
  const count = model.group === "image" && Number.isFinite(rawCount) ? Math.min(4, Math.max(1, Math.floor(rawCount))) : 1;
  const rawInput = Number(params["inputVideoSeconds"]);
  const inputVideoSeconds = Number.isFinite(rawInput) && rawInput > 0 ? rawInput : undefined;
  const rawSpeech = Number(params["speechSeconds"]);
  const speechSeconds = model.group === "avatar" && Number.isFinite(rawSpeech) && rawSpeech > 0 ? rawSpeech : undefined;
  return { ...def, aspect, size, quality, videoQuality, duration, sound, count, ...(speechSeconds ? { speechSeconds } : {}), ...(inputVideoSeconds ? { inputVideoSeconds } : {}) };
}

/** Стоимость одной единицы генерации (1 картинка / 1 видео / 1 аватар) в кредитах. */
export function contentUnitCost(model: ContentModel, params: Record<string, unknown>): number {
  const s = settingsFromParams(model, params);
  return estimateCost(model, { ...s, count: 1 });
}

/** Итоговая стоимость запуска генерации в кредитах (с учётом count для картинок). */
export function contentCost(model: ContentModel, params: Record<string, unknown>): number {
  const s = settingsFromParams(model, params);
  return estimateCost(model, s);
}

/**
 * Динамический расчёт стоимости генерации по минимальной закупочной цене среди активных провайдеров
 * (2.0x для базовых моделей, 2.5x для топовых). При отсутствии предложений откатывается к estimateCost.
 */
export function estimateRoutedCost(
  model: ContentModel,
  s: GenerationSettings,
  activeProviders: readonly ProviderId[],
  fxRate?: number,
): number {
  const variant =
    model.group === "image"
      ? effectiveImageSize(model, s.size, s.aspect)
      : model.group === "avatar"
        ? "720p"
        : s.videoQuality;
  const best = resolveBestOffer(model.id, { variant }, activeProviders);
  if (!best) return estimateCost(model, s);
  return calculateTotalClientCredits(
    best,
    {
      count: s.count,
      duration: s.duration,
      ...(billsInputVideo(model) && s.inputVideoSeconds !== undefined ? { inputVideoSeconds: s.inputVideoSeconds } : {}),
      ...(s.speechSeconds !== undefined ? { speechSeconds: s.speechSeconds } : {}),
    },
    undefined,
    fxRate,
  );
}

/**
 * Редактор «Картинки» (1.442): карточка генерации в ленте.
 * По умолчанию Nano Banana Pro, 2K, 1 шт.; формат подбирается из текста запроса.
 */
export const IMAGE_STUDIO_DEFAULT_MODEL = "nano-banana-pro";
export const IMAGE_STUDIO_DEFAULT_ASPECT = "4:5";

export function imageStudioDefaults(prompt: string): GenerationSettings {
  const model = contentModel(IMAGE_STUDIO_DEFAULT_MODEL);
  return {
    ...defaultSettings(model),
    size: model.sizes?.includes("2K") ? "2K" : "1K",
    aspect: aspectFromPrompt(prompt) ?? IMAGE_STUDIO_DEFAULT_ASPECT,
    count: 1,
  };
}

/** Смена модели в карточке: размер сбрасывается на 1K, формат, количество и качество остаются. */
export function imageStudioSwitchModel(prev: GenerationSettings, model: ContentModel): GenerationSettings {
  return { ...adaptSettings(prev, model), size: "1K", aspect: prev.aspect, count: prev.count };
}

/**
 * Формат из текста запроса: явное «9:16» (или 9х16, 9/16) важнее слов.
 * null - подсказок нет, остаётся формат по умолчанию.
 */
export function aspectFromPrompt(prompt: string): string | null {
  const text = prompt.toLowerCase().replace(/ё/g, "е");
  const m = /(?:^|[^\d])(\d{1,2})\s*[:x×х/]\s*(\d{1,2})(?![\d])/.exec(text);
  if (m) {
    const a = `${m[1]}:${m[2]}`;
    if ((IMAGE_ASPECTS as readonly string[]).includes(a)) return a;
  }
  const rules: [RegExp, string][] = [
    [/стори|stories|story|рилс|reels|тикток|tiktok|tik tok|shorts|шортс|на весь экран телефона/, "9:16"],
    [/горизонт|альбомн|youtube|ютуб|превью для видео|презентац|баннер|обложк[аиу]? для видео|широкоформат/, "16:9"],
    [/квадрат|аватар|аватарк|юзерпик/, "1:1"],
    [/карусел|лент[аеуы] instagram|лент[аеуы] инстаграм|пост в instagram|пост в инстаграм/, "4:5"],
    [/pinterest|пинтерест/, "2:3"],
    [/telegram|телеграм/, "3:4"],
    [/вертикал/, "9:16"],
  ];
  for (const [re, a] of rules) if (re.test(text)) return a;
  return null;
}

/** Тип записи в «Моём контенте». */
export type ContentKind = "image" | "carousel" | "video" | "avatar";

export function kindOfModel(model: ContentModel): ContentKind {
  return model.group === "image" ? "image" : model.group === "avatar" ? "avatar" : "video";
}

export const CONTENT_FILTERS = ["all", "images", "carousels", "videos", "hidden"] as const;
export type ContentFilter = (typeof CONTENT_FILTERS)[number];

/** Модели для списка: без запроса - вкладка group, с запросом - поиск по всем моделям из allowed (1.439: редактор «Картинки» ищет только среди картинок). */
export function filterModels(
  query: string,
  group: ContentModelGroup,
  describe: (id: string) => string,
  allowed: readonly ContentModelGroup[] = ["image", "video", "avatar"],
) {
  const q = query.trim().toLowerCase();
  return CONTENT_MODELS.filter((m) =>
    allowed.includes(m.group) &&
    (q ? `${m.name} ${describe(m.id)}`.toLowerCase().includes(q) : m.group === group),
  );
}
