import { contentModel, contentUnitCost } from "./content-models";
/**
 * Карусели (1.441): дизайнерская карусель - текст на оформленных фонах, без платной генерации.
 * Документ карусели хранится в generated_content (kind = carousel, params.carousel - JSON), миграция не нужна.
 */
import { sanitizeDashes } from "./hook-text";
import { normalizeCarouselPresetId, type CarouselPresetId } from "./carousel-presets";
import {
  applyCarouselStructure,
  pickLayoutFields,
  readLayoutFields,
  type SlideCompare,
  type SlideLayout,
  type SlideStat,
} from "./carousel-structure";
export { SLIDE_LAYOUTS, applyCarouselStructure, isSlideLayout, type SlideCompare, type SlideLayout, type SlideStat } from "./carousel-structure";
export { CAROUSEL_PRESET_IDS, CAROUSEL_PRESETS, isCarouselPresetId, normalizeCarouselPresetId, getCarouselPreset, type CarouselPresetId, type CarouselPresetMeta } from "./carousel-presets";

export type AlignV = "top" | "center" | "bottom";
export type AlignH = "left" | "center" | "right";
export type CarouselSlide = {
  title: string;
  subtitle: string;
  cta: string;
  username: string;
  alignV: AlignV;
  alignH: AlignH;
  showNumber: boolean;
  /** Выбранное фото из галереи (/templates/image/...), опционально. */
  photoUrl?: string | undefined;
  /** Роль и макет слайда: хук, акцентный, текст, цифра, статистика, сравнение, чек-лист, призыв. */
  layout?: SlideLayout | undefined;
  bigNum?: string | undefined;
  stats?: SlideStat[] | undefined;
  items?: string[] | undefined;
  compare?: SlideCompare | undefined;
};
export type PaletteId = "night" | "ocean" | "snow" | "forest" | "graphite";
export type FontId = "inter" | "serif" | "narrow";
export type CarouselDoc = {
  v: 1;
  topic: string;
  angle: AngleId;
  label: string;
  slides: CarouselSlide[];
  caption: string;
  palette: PaletteId;
  font: FontId;
  /** Визуальный стиль слайдов (8 курируемых пресетов). */
  preset?: CarouselPresetId | undefined;
  /** «designer» - оформленные фоны; «ai» - свой фон от нейросети на каждый слайд (1.443). */
  format: CarouselFormat;
  /** Id строк generated_content с фоном слайда (по индексу), пусто - фона нет. Пишет только сервер. */
  bgIds: string[];
};
export type CarouselFormat = "designer" | "ai";

/** Самая дешёвая подходящая модель для фонов слайдов. */
export const CAROUSEL_BG_MODEL_ID = "nano-banana-2-lite";

/**
 * Цена фонов от нейросети для карусели: цена одной картинки модели фонов (1 к 1 с ценой провайдера)
 * x число слайдов, для которых фон реально генерируется. Карусель без ИИ-фонов за фоны не платит.
 */
export function carouselBackgroundUnitCost(): number {
  return contentUnitCost(contentModel(CAROUSEL_BG_MODEL_ID), { size: "1K" });
}
export function carouselBackgroundsCost(slides: number): number {
  return carouselBackgroundUnitCost() * Math.max(0, Math.floor(slides));
}

export const CAROUSEL_MODEL_ID = "carousel-designer";
export const CAROUSEL_DAILY_CAP = 20;
export const SLIDES_MIN = 3;
export const SLIDES_MAX = 12;
export const SLIDES_DEFAULT = 10;

export type Palette = { bg: string; bg2: string; text: string; muted: string; accent: string; accentText: string };
/** Без фиолетового и жёлтого. */
export const PALETTES: Record<PaletteId, Palette> = {
  night: { bg: "#0f1115", bg2: "#1a1d24", text: "#ffffff", muted: "#a7adb8", accent: "#f4f4f5", accentText: "#0f1115" },
  ocean: { bg: "#0b2540", bg2: "#123a63", text: "#ffffff", muted: "#b6c8dc", accent: "#38bdf8", accentText: "#0b2540" },
  snow: { bg: "#f6f4ef", bg2: "#ebe7de", text: "#141414", muted: "#5b5b5b", accent: "#e4572e", accentText: "#ffffff" },
  forest: { bg: "#0f2e24", bg2: "#174536", text: "#f2f2ee", muted: "#b9cfc4", accent: "#6ee7b7", accentText: "#0f2e24" },
  graphite: { bg: "#1f2328", bg2: "#2b3038", text: "#ffffff", muted: "#b3b8c0", accent: "#f87171", accentText: "#1f2328" },
};
export const PALETTE_ORDER: PaletteId[] = ["night", "ocean", "snow", "forest", "graphite"];
export const PALETTE_LABELS: Record<PaletteId, string> = {
  night: "Тёмный",
  ocean: "Океан",
  snow: "Бумага",
  forest: "Хвоя",
  graphite: "Графит",
};
export type CarouselAspect = "3:4" | "4:5" | "1:1";
export function slidePngFileName(index: number): string {
  const n = String(index + 1).padStart(2, "0");
  return index === 0 ? `${n}-cover.png` : `${n}-slide.png`;
}
export const FONTS: Record<FontId, { family: string; weight: number }> = {
  inter: { family: '"Inter", "Inter Fallback", Arial, sans-serif', weight: 800 },
  serif: { family: 'Georgia, "Times New Roman", serif', weight: 700 },
  narrow: { family: '"Arial Narrow", "Roboto Condensed", Arial, sans-serif', weight: 700 },
};
export const FONT_ORDER: FontId[] = ["inter", "serif", "narrow"];

export const ANGLES = ["checklist", "myths", "compare", "steps", "mistakes", "story"] as const;
export type AngleId = (typeof ANGLES)[number];
export const ANGLE_LABELS: Record<AngleId, string> = {
  checklist: "Чек-лист",
  myths: "Миф или факт",
  compare: "Сравнение",
  steps: "Пошагово",
  mistakes: "Ошибки",
  story: "История",
};
export function isAngle(v: unknown): v is AngleId {
  return typeof v === "string" && (ANGLES as readonly string[]).includes(v);
}

/** Следующее оформление: «Поменяй цвета и шрифт». */
export function nextDesign(doc: Pick<CarouselDoc, "palette" | "font">): { palette: PaletteId; font: FontId } {
  const pi = PALETTE_ORDER.indexOf(doc.palette);
  const fi = FONT_ORDER.indexOf(doc.font);
  return { palette: PALETTE_ORDER[(pi + 1) % PALETTE_ORDER.length]!, font: FONT_ORDER[(fi + 1) % FONT_ORDER.length]! };
}

const clip = (s: unknown, max: number) => sanitizeDashes(typeof s === "string" ? s : "").replace(/\s+\n/g, "\n").trim().slice(0, max);

export function blankSlide(over: Partial<CarouselSlide> = {}): CarouselSlide {
  return { title: "", subtitle: "", cta: "", username: "", alignV: "center", alignH: "left", showNumber: true, ...over };
}

export function normalizeSlide(raw: unknown): CarouselSlide {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    title: clip(r["title"], 140),
    subtitle: clip(r["subtitle"], 400),
    cta: clip(r["cta"], 40),
    username: clip(r["username"], 40),
    alignV: r["alignV"] === "top" || r["alignV"] === "bottom" ? r["alignV"] : "center",
    alignH: r["alignH"] === "center" || r["alignH"] === "right" ? r["alignH"] : "left",
    showNumber: r["showNumber"] !== false,
    ...(typeof r["photoUrl"] === "string" && /^\/templates\/image\/[a-zA-Z0-9._-]+$/.test(r["photoUrl"]) ? { photoUrl: r["photoUrl"] } : {}),
    ...pickLayoutFields(readLayoutFields(r)),
  };
}

export function normalizeDoc(raw: unknown): CarouselDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const slides = Array.isArray(r["slides"]) ? r["slides"].slice(0, SLIDES_MAX).map(normalizeSlide) : [];
  if (slides.length === 0) return null;
  const palette = PALETTE_ORDER.includes(r["palette"] as PaletteId) ? (r["palette"] as PaletteId) : "night";
  const font = FONT_ORDER.includes(r["font"] as FontId) ? (r["font"] as FontId) : "inter";
  return {
    v: 1,
    topic: clip(r["topic"], 300),
    angle: isAngle(r["angle"]) ? r["angle"] : "checklist",
    label: clip(r["label"], 40),
    slides,
    caption: clip(r["caption"], 2200),
    palette,
    font,
    ...(normalizeCarouselPresetId(r["preset"]) ? { preset: normalizeCarouselPresetId(r["preset"]) } : {}),
    format: r["format"] === "ai" ? "ai" : "designer",
    bgIds: Array.isArray(r["bgIds"])
      ? r["bgIds"].slice(0, SLIDES_MAX).map((x) => (typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x) ? x : ""))
      : [],
  };
}

/** Документ из строки generated_content.params.carousel. */
export function parseDoc(json: unknown): CarouselDoc | null {
  if (typeof json !== "string") return null;
  try {
    return normalizeDoc(JSON.parse(json));
  } catch {
    return null;
  }
}

export type CarouselAnswers = {
  topic: string;
  angle: AngleId;
  slidesCount: number;
  showUsername: boolean;
  username: string;
  showNumbers: boolean;
  ctaLast: boolean;
  notes: string;
};

export type PlanSlide = { title: string; subtitle: string } & Pick<CarouselSlide, "layout" | "bigNum" | "stats" | "items" | "compare">;
export type PlanText = { label: string; slides: PlanSlide[]; cta: string; caption: string };

/** Запасной план без модели: честные заготовки по подходу, текст правится в «Редактировать». */
export function fallbackPlan(a: CarouselAnswers): PlanText {
  const topic = clip(a.topic, 120) || "твоя тема";
  const n = Math.min(SLIDES_MAX, Math.max(SLIDES_MIN, Math.round(a.slidesCount) || SLIDES_DEFAULT));
  const body = n - 2;
  const item = (i: number): { title: string; subtitle: string } => {
    switch (a.angle) {
      case "myths":
        return { title: "Миф " + i + ": так делают все", subtitle: "Что думают про «" + topic + "» и как на самом деле. Замени на свой пример." };
      case "compare":
        return { title: i % 2 ? "Как делают обычно" : "Как лучше", subtitle: "Сравни подход по теме «" + topic + "»: что меняется и почему." };
      case "steps":
        return { title: "Шаг " + i, subtitle: "Что сделать на этом шаге по теме «" + topic + "». Одно действие - одна мысль." };
      case "mistakes":
        return { title: "Ошибка " + i, subtitle: "Почему так не работает и что сделать вместо этого." };
      case "story":
        return { title: i === 1 ? "С чего всё началось" : i === body ? "Что из этого вышло" : "Что было дальше", subtitle: "Короткий кусок истории про «" + topic + "»." };
      default:
        return { title: "Пункт " + i, subtitle: "Проверь это, прежде чем браться за «" + topic + "»." };
    }
  };
  const covers: Record<AngleId, string> = {
    checklist: "Чек-лист: " + topic,
    myths: "Мифы про " + topic,
    compare: topic + ": как лучше",
    steps: topic + " по шагам",
    mistakes: body + " ошибок: " + topic,
    story: "Моя история: " + topic,
  };
  return {
    label: ANGLE_LABELS[a.angle].toUpperCase(),
    slides: [
      { title: covers[a.angle], subtitle: "Сохрани, чтобы не потерять" },
      ...Array.from({ length: body }, (_, i) => item(i + 1)),
      { title: "Сохрани и попробуй", subtitle: "Напиши в комментариях, какой пункт берёшь первым." },
    ],
    cta: a.ctaLast ? "Сохранить" : "",
    caption: covers[a.angle] + "\n\nЛистай карусель и сохрани, чтобы вернуться. Какой пункт откликнулся? Пиши в комментариях.",
  };
}

/** План + ответы -> документ карусели. */
export function docFromPlan(
  a: CarouselAnswers,
  plan: PlanText,
  design: { palette: PaletteId; font: FontId; preset?: CarouselPresetId | undefined },
  format: CarouselFormat = "designer",
): CarouselDoc {
  const n = plan.slides.length;
  const username = a.showUsername ? clip(a.username, 40) : "";
  const slides = applyCarouselStructure(plan.slides.slice(0, SLIDES_MAX)).map((s, i) =>
    blankSlide({
      title: clip(s.title, 140),
      subtitle: clip(s.subtitle, 400),
      cta: i === n - 1 && a.ctaLast ? clip(plan.cta, 40) || "Сохранить" : "",
      username,
      alignV: i === 0 ? "bottom" : "center",
      showNumber: a.showNumbers,
      ...pickLayoutFields(s),
    }),
  );
  return { v: 1, topic: clip(a.topic, 300), angle: a.angle, label: clip(plan.label, 40), slides, caption: clip(plan.caption, 2200), ...design, format, bgIds: [] };
}

export function normalizePlan(raw: unknown, want: number): PlanText | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const slides = Array.isArray(r["slides"])
    ? r["slides"]
        .map((s) => {
          const o = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
          return { title: clip(o["title"], 140), subtitle: clip(o["subtitle"], 400), ...pickLayoutFields(readLayoutFields(o)) };
        })
        .filter((s) => s.title)
    : [];
  if (slides.length < Math.min(SLIDES_MIN, want)) return null;
  return {
    label: clip(r["label"], 40).toUpperCase(),
    slides: applyCarouselStructure(slides.slice(0, SLIDES_MAX)),
    cta: clip(r["cta"], 40),
    caption: clip(r["caption"], 2200),
  };
}

/** Имя файла слайда: xreels-karusel-1.jpg. */
export function slideFileName(i: number): string {
  return "xreels-karusel-" + (i + 1) + ".jpg";
}

/** Служебные картинки-фоны каруселей не показываем в списках (задел под фоны от нейросети). */
export function isCarouselBackground(g: { params: Record<string, unknown> }): boolean {
  return g.params["carousel_bg"] === true;
}

/** Промпт фона слайда: без текста и букв, спокойная зона под надпись, 3:4. */
export function backgroundPrompt(doc: Pick<CarouselDoc, "topic" | "slides">, index: number): string {
  const s = doc.slides[index];
  const topic = (doc.topic || s?.title || "").slice(0, 200);
  const idea = (s?.title || "").slice(0, 140);
  return [
    "Atmospheric photographic background for an Instagram carousel slide, vertical 3:4.",
    topic ? "Topic: " + topic + "." : "",
    idea && idea !== topic ? "Slide idea: " + idea + "." : "",
    "No text, no letters, no captions, no logos, no watermarks. Calm composition with large empty areas for overlaid text, soft depth of field, natural light.",
  ]
    .filter(Boolean)
    .join(" ");
}

export type BgStatus = "none" | "processing" | "ready" | "failed";

/** Сколько фонов уже есть у карусели (строка заведена). */
export function hasBackgrounds(doc: Pick<CarouselDoc, "bgIds">): boolean {
  return doc.bgIds.some(Boolean);
}

/** Первым слайдом всегда закреплена обложка. */
export function isCoverLocked(index: number): boolean {
  return index === 0;
}

/** Последний слайд с призывом (CTA) закреплён в конце карусели. */
export function isCtaLocked(slides: readonly Pick<CarouselSlide, "cta">[], index: number): boolean {
  return slides.length > 1 && index === slides.length - 1 && Boolean(slides[index]?.cta?.trim());
}

/** Можно ли переставить слайд с позиции from на позицию to (с учётом закрепления обложки и CTA). */
export function canMoveSlide(slides: readonly Pick<CarouselSlide, "cta">[], from: number, to: number): boolean {
  if (from === to) return false;
  if (from < 0 || from >= slides.length || to < 0 || to >= slides.length) return false;
  if (isCoverLocked(from) || isCoverLocked(to)) return false;
  if (isCtaLocked(slides, from) || isCtaLocked(slides, to)) return false;
  return true;
}

/** Перестановка слайда с позиции from на позицию to. */
export function moveSlide<T extends Pick<CarouselSlide, "cta">>(slides: readonly T[], from: number, to: number): { slides: T[]; activeIndex: number } {
  if (!canMoveSlide(slides, from, to)) return { slides: [...slides], activeIndex: from };
  const next = [...slides];
  const [item] = next.splice(from, 1);
  if (!item) return { slides: [...slides], activeIndex: from };
  next.splice(to, 0, item);
  return { slides: next, activeIndex: to };
}

/** Вставить новый слайд после index (или перед финальным CTA, если index - последний слайд с CTA). */
export function insertSlideAfter(
  slides: readonly CarouselSlide[],
  afterIndex: number,
  over: Partial<CarouselSlide> = {},
): { slides: CarouselSlide[]; activeIndex: number } | null {
  if (slides.length >= SLIDES_MAX) return null;
  const clamped = Math.max(0, Math.min(slides.length - 1, afterIndex));
  const at = isCtaLocked(slides, clamped) ? clamped : clamped + 1;
  const ref = slides[Math.min(clamped, slides.length - 1)];
  const created = blankSlide({
    title: "Новый слайд",
    subtitle: "Напиши короткий тезис или идею для этого слайда.",
    username: ref?.username ?? "",
    showNumber: ref?.showNumber ?? true,
    alignV: "center",
    alignH: "left",
    ...over,
  });
  const next = [...slides];
  next.splice(at, 0, created);
  return { slides: next, activeIndex: at };
}

/** Удалить слайд по индексу. Последний оставшийся слайд удалить нельзя. */
export function removeSlideAt(
  slides: readonly CarouselSlide[],
  index: number,
): { slides: CarouselSlide[]; removed: CarouselSlide; activeIndex: number } | null {
  if (slides.length <= 1 || index < 0 || index >= slides.length) return null;
  const next = [...slides];
  const [removed] = next.splice(index, 1);
  if (!removed) return null;
  return { slides: next, removed, activeIndex: Math.min(index, next.length - 1) };
}

/** Локальное добавление слайда в план (без перегенерации через ИИ). */
export function insertPlanSlide(
  slides: readonly { title: string; subtitle: string }[],
  afterIndex?: number,
): { title: string; subtitle: string }[] | null {
  if (slides.length >= SLIDES_MAX) return null;
  const next = [...slides];
  const at = afterIndex === undefined ? Math.max(1, next.length - 1) : Math.max(1, Math.min(next.length, afterIndex + 1));
  next.splice(at, 0, { title: "Новый слайд " + (at + 1), subtitle: "Короткий тезис по теме." });
  return next;
}

/** Локальное удаление слайда из плана (минимум 1 слайд должен остаться). */
export function removePlanSlide(
  slides: readonly { title: string; subtitle: string }[],
  index: number,
): { title: string; subtitle: string }[] | null {
  if (slides.length <= 1 || index < 0 || index >= slides.length) return null;
  return slides.filter((_, i) => i !== index);
}

/** Локальная перестановка слайда в плане (обложка 0 закреплена первой). */
export function movePlanSlide(
  slides: readonly { title: string; subtitle: string }[],
  from: number,
  to: number,
): { title: string; subtitle: string }[] {
  if (from <= 0 || to <= 0 || from >= slides.length || to >= slides.length || from === to) return [...slides];
  const next = [...slides];
  const [item] = next.splice(from, 1);
  if (!item) return [...slides];
  next.splice(to, 0, item);
  return next;
}
