import type { AngleId, FontId, PaletteId } from "./carousel";

export const CAROUSEL_PRESET_IDS = [
  "editorial",
  "clean-frame",
  "dark-glass",
  "split-story",
  "polaroid",
  "magazine",
] as const;

export type CarouselPresetId = (typeof CAROUSEL_PRESET_IDS)[number];

export type CarouselPresetMeta = {
  id: CarouselPresetId;
  name: string;
  shortTag: string;
  description: string;
  bestFor: string;
  recommendedAngle: AngleId;
  palette: PaletteId;
  font: FontId;
  swatchBg: string;
  swatchAccent: string;
  previewSrc: string;
  defaultPhotoFile: string;
  sample: {
    label: string;
    title: string;
    subtitle: string;
    cta: string;
    username: string;
  };
};

/** 6 минималистичных фото-стилей каруселей xReels (1080x1350, 4:5). Без фиолетового и жёлтого. */
export const CAROUSEL_PRESETS: readonly CarouselPresetMeta[] = [
  {
    id: "editorial",
    name: "Кинокадр",
    shortTag: "Фото на весь экран",
    description: "Полноэкранное живое фото, мягкий нижний градиент, крупный белый заголовок и чистый счётчик слайдов.",
    bestFor: "Личный бренд, экспертные разборы, хуки",
    recommendedAngle: "mistakes",
    palette: "night",
    font: "inter",
    swatchBg: "#0E1013",
    swatchAccent: "#FFFFFF",
    previewSrc: "/templates/carousel/editorial.webp",
    defaultPhotoFile: "01-expert-portrait.jpg",
    sample: {
      label: "ЛИЧНЫЙ БРЕНД",
      title: "Почему твои Reels досматривают только до 3-й секунды",
      subtitle: "3 правки в первом кадре, которые удваивают удержание",
      cta: "Сохранить разбор",
      username: "@xreels.one",
    },
  },
  {
    id: "clean-frame",
    name: "Белая галерея",
    shortTag: "Чистая рамка",
    description: "Тёплый белый фон, аккуратное фото в скруглённой рамке сверху и лаконичная типографика снизу.",
    bestFor: "Чек-листы, контент-планы, лайфстайл",
    recommendedAngle: "checklist",
    palette: "snow",
    font: "inter",
    swatchBg: "#FAFAFA",
    swatchAccent: "#111214",
    previewSrc: "/templates/carousel/clean-frame.webp",
    defaultPhotoFile: "05-lifestyle.jpg",
    sample: {
      label: "СИСТЕМА",
      title: "Контент-план на месяц за один утренний кофе",
      subtitle: "Простая система из 4 рубрик, чтобы снимать без выгорания - и стабильно получать заявки.",
      cta: "Забрать систему",
      username: "@xreels.one",
    },
  },
  {
    id: "dark-glass",
    name: "Тёмное стекло",
    shortTag: "Антрацит и стекло",
    description: "Глубокий тёмный фон с живым фото и аккуратной полупрозрачной стеклянной плашкой под текст.",
    bestFor: "Упаковка продукта, премиальный визуал, кейсы",
    recommendedAngle: "compare",
    palette: "graphite",
    font: "inter",
    swatchBg: "#0B0C0E",
    swatchAccent: "#D1D5DB",
    previewSrc: "/templates/carousel/dark-glass.webp",
    defaultPhotoFile: "06-studio-macro.jpg",
    sample: {
      label: "УПАКОВКА БРЕНДА",
      title: "Дорогой визуал продаёт до того, как ты назвал цену",
      subtitle: "Как за 15 минут убрать лишний шум из ленты и поднять средний чек.",
      cta: "Смотреть разбор",
      username: "@xreels.one",
    },
  },
  {
    id: "split-story",
    name: "Две половины",
    shortTag: "Фото + текст",
    description: "Верхняя половина - чистое фото без текста, нижняя - матовый спокойный фон и чёткий заголовок.",
    bestFor: "Пошаговые разборы, схемы, алгоритмы",
    recommendedAngle: "steps",
    palette: "snow",
    font: "inter",
    swatchBg: "#F5F4F0",
    swatchAccent: "#121316",
    previewSrc: "/templates/carousel/split-story.webp",
    defaultPhotoFile: "07-modern-arch.jpg",
    sample: {
      label: "СИСТЕМА ОХВАТОВ",
      title: "Алгоритм любит не частоту, а ясную архитектуру блога",
      subtitle: "Собери понятный маршрут от первого ролика до подписки - и просмотры начнут работать на тебя.",
      cta: "Сохранить маршрут",
      username: "@xreels.one",
    },
  },
  {
    id: "polaroid",
    name: "Карточка с воздухом",
    shortTag: "Поля и антиква",
    description: "Широкие спокойные поля, стильная фото-карточка по центру и выразительный короткий хук антиквой.",
    bestFor: "Мифы и факты, эстетичные заметки, наблюдения",
    recommendedAngle: "myths",
    palette: "snow",
    font: "serif",
    swatchBg: "#F3F2EE",
    swatchAccent: "#151515",
    previewSrc: "/templates/carousel/polaroid.webp",
    defaultPhotoFile: "14-clean-minimalism.jpg",
    sample: {
      label: "ВИЗУАЛ БЕЗ ШУМА",
      title: "Тишина в кадре цепляет сильнее, чем кричащий монтаж",
      subtitle: "Листай - покажу 4 приёма чистого визуала",
      cta: "Забрать приёмы",
      username: "@xreels.one",
    },
  },
  {
    id: "magazine",
    name: "Обложка 2026",
    shortTag: "Журнальный портрет",
    description: "Полноэкранный портрет или лайфстайл-кадр, тонкая белая шапка сверху и крупный заголовок антиквой без рамок.",
    bestFor: "Истории, манифесты, сильные обложки",
    recommendedAngle: "story",
    palette: "night",
    font: "serif",
    swatchBg: "#141312",
    swatchAccent: "#F5F5F4",
    previewSrc: "/templates/carousel/magazine.webp",
    defaultPhotoFile: "08-fashion-editorial.jpg",
    sample: {
      label: "ВЫПУСК 2026",
      title: "Личный бренд, который хочется читать",
      subtitle: "Как упаковать экспертность без шаблонов, пафоса и визуального шума",
      cta: "Читать дальше",
      username: "@xreels.one",
    },
  },
];

const PRESET_MAP: Record<CarouselPresetId, CarouselPresetMeta> = Object.fromEntries(
  CAROUSEL_PRESETS.map((p) => [p.id, p]),
) as Record<CarouselPresetId, CarouselPresetMeta>;

const LEGACY_PRESET_MAP: Record<string, CarouselPresetId> = {
  swiss: "split-story",
  "minimal-light": "clean-frame",
  noir: "dark-glass",
  "mesh-gradient": "editorial",
  "photo-story": "magazine",
  "bold-poster": "editorial",
  bento: "split-story",
};

export function isCarouselPresetId(v: unknown): v is CarouselPresetId {
  return typeof v === "string" && (CAROUSEL_PRESET_IDS as readonly string[]).includes(v);
}

export function normalizeCarouselPresetId(v: unknown): CarouselPresetId | undefined {
  if (isCarouselPresetId(v)) return v;
  if (typeof v === "string" && v in LEGACY_PRESET_MAP) return LEGACY_PRESET_MAP[v];
  return undefined;
}

export function getCarouselPreset(id?: CarouselPresetId | null): CarouselPresetMeta {
  if (id && isCarouselPresetId(id)) return PRESET_MAP[id];
  return PRESET_MAP.editorial;
}
