/**
 * «Видео с нейросетями» (1.443): карточка генерации видео в ленте редактора.
 * Модели, длительность и качество берём из каталога content-models (то, что умеет провайдер).
 * Цена - оценка в кредитах xReels: опора CREDIT_COSTS.video = Seedance 2.0 Fast, 6 с, 720p;
 * остальное пропорционально цене секунды модели и разрешению. Кредиты не списываются.
 */
import { CREDIT_COSTS } from "./credits";
import { CONTENT_MODELS, contentModel, videoAspects, videoQualities, type ContentModel, type ContentSlot } from "./content-models";

export const VIDEO_STUDIO_MODELS: readonly string[] = ["muse-video-2", "happywan", "happywan-prime", "seedance-2-mini", "seedance-2-fast", "seedance-2-pro", "seedance-2-5", "google-omni-flash", "seedance-2-6"];
export const VIDEO_STUDIO_DEFAULT_MODEL = "seedance-2-fast";
export const VIDEO_STUDIO_DEFAULT_DURATION = 6;

export function videoStudioModels(): ContentModel[] {
  return CONTENT_MODELS.filter((m) => VIDEO_STUDIO_MODELS.includes(m.id));
}

/** Относительная цена секунды 720p (Fast = 1). */
const PER_SEC: Record<string, number> = {
  "seedance-2-mini": 9.6 / 15,
  "seedance-2-fast": 1,
  "seedance-2-pro": 19 / 15,
  "seedance-2-5": 29 / 15,
  "google-omni-flash": 12.8 / 15,
  "happywan": 20 / 15,
  "happywan-prime": 28 / 15,
  "muse-video-2": 6 / 15,
  "seedance-2-6": 31 / 15,
};
const QUALITY: Record<string, number> = { "480p": 0.5, "720p": 1, "1080p": 2.5, "4K": 5 };
const HAPPYWAN_QUALITY: Record<string, number> = { "480p": 0.5, "720p": 1, "1080p": 2, "4K": 4 };

export type VideoCardSettings = {
  model: string;
  duration: number;
  aspect: string;
  quality: string;
  sound: boolean;
};

export function videoPrice(s: VideoCardSettings): number {
  const per = PER_SEC[s.model] ?? 1;
  const qMap = s.model === "happywan" || s.model === "happywan-prime" ? HAPPYWAN_QUALITY : QUALITY;
  const q = qMap[s.quality] ?? 1;
  return Math.max(1, Math.round((CREDIT_COSTS.video * per * q * s.duration) / VIDEO_STUDIO_DEFAULT_DURATION));
}

/** Сколько видео с такими настройками хватит на остаток. */
export function videosLeft(balance: number, price: number): number {
  return price > 0 ? Math.max(0, Math.floor(balance / price)) : 0;
}

export function clampVideoSettings(s: VideoCardSettings): VideoCardSettings {
  const model = contentModel(VIDEO_STUDIO_MODELS.includes(s.model) ? s.model : VIDEO_STUDIO_DEFAULT_MODEL);
  const d = model.duration ?? { min: 4, max: 15, def: 6 };
  const aspects = videoAspects(model);
  const qualities = videoQualities(model);
  return {
    model: model.id,
    duration: Math.round(Math.min(d.max, Math.max(d.min, s.duration))),
    aspect: aspects.includes(s.aspect) ? s.aspect : aspects[0]!,
    quality: qualities.includes(s.quality) ? s.quality : (qualities.includes("720p") ? "720p" : qualities[0]!),
    // У Google Omni Flash и Muse Video 2.0 нет переключателя звука у провайдера (Muse всегда со звуком).
    sound: model.id === "google-omni-flash" ? false : model.id === "muse-video-2" ? true : s.sound,
  };
}

/** Слоты-референсы карточки в порядке образца. */
export const VIDEO_SLOTS: readonly ContentSlot[] = ["firstFrame", "lastFrame", "imageRefs", "videoRefs", "audioRefs"];

export function slotsFor(modelId: string): readonly ContentSlot[] {
  return contentModel(modelId).slots.filter((s) => VIDEO_SLOTS.includes(s));
}

export function soundSupported(modelId: string): boolean {
  return modelId !== "google-omni-flash" && modelId !== "muse-video-2";
}

/** Длительность и формат из текста запроса: «6 секунд», «10 сек», «9:16», «вертикальное». */
export function hintsFromPrompt(text: string): { duration?: number; aspect?: string } {
  const t = text.toLowerCase().replace(/ё/g, "е");
  const out: { duration?: number; aspect?: string } = {};
  const d = /(\d{1,2})\s*(?:-?\s*)(?:секунд|сек|с\b|s\b|sec)/.exec(t);
  if (d) out.duration = Number(d[1]);
  const a = /(?:^|[^\d])(9|16|1)\s*[:x×х/]\s*(16|9|1)(?!\d)/.exec(t);
  if (a && ["9:16", "16:9", "1:1"].includes(a[1] + ":" + a[2])) out.aspect = a[1] + ":" + a[2];
  else if (/вертикал|reels|рилс|stories|сторис|tiktok|тикток|shorts/.test(t)) out.aspect = "9:16";
  else if (/горизонт|youtube|ютуб|презентац/.test(t)) out.aspect = "16:9";
  else if (/квадрат/.test(t)) out.aspect = "1:1";
  return out;
}

export function defaultVideoSettings(prompt: string): VideoCardSettings {
  const h = hintsFromPrompt(prompt);
  return clampVideoSettings({
    model: VIDEO_STUDIO_DEFAULT_MODEL,
    duration: h.duration ?? VIDEO_STUDIO_DEFAULT_DURATION,
    aspect: h.aspect ?? "9:16",
    quality: "720p",
    sound: false,
  });
}
