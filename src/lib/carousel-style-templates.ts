import type { AngleId, FontId, PaletteId } from "./carousel";
import { CAROUSEL_PRESETS, type CarouselPresetId } from "./carousel-presets";

export type CarouselStyleTemplate = {
  id: string;
  /** Точный id стиля генератора «Карусели». */
  preset: CarouselPresetId;
  title: { ru: string; en: string };
  lead: { ru: string; en: string };
  badge: { ru: string; en: string };
  angle: AngleId;
  palette: PaletteId;
  font: FontId;
  slidesCount: number;
  aspect: "4:5";
  previewSrc: string;
  /** Все слайды превью карусели (от обложки до финала) для листания в модальном окне. */
  previewSlides: readonly string[];
  prompt: { ru: string; en: string };
};

type HubCopy = {
  titleEn: string;
  lead: { ru: string; en: string };
  slidesCount: number;
  prompt: { ru: string; en: string };
};

/** Число слайдов совпадает со счётчиком на обложке превью. */
const HUB_COPY: Record<CarouselPresetId, HubCopy> = {
  editorial: {
    titleEn: "Cinema frame",
    lead: {
      ru: "Фото на весь экран, мягкий низ и крупный белый заголовок",
      en: "Full-bleed photo, soft lower fade and a large white title",
    },
    slidesCount: 5,
    prompt: {
      ru: "Собери карусель в стиле «Кинокадр»: почему твои Reels досматривают только до 3-й секунды и какие 3 правки в первом кадре поднимают удержание",
      en: "Create a Cinema frame carousel: why your Reels drop off by the 3rd second and 3 first-frame fixes that lift retention",
    },
  },
  "clean-frame": {
    titleEn: "White gallery",
    lead: {
      ru: "Тёплый белый фон, фото в скруглённой рамке и спокойный текст снизу",
      en: "Warm white canvas, photo in a rounded frame and calm type below",
    },
    slidesCount: 6,
    prompt: {
      ru: "Собери карусель в стиле «Белая галерея»: контент-план на месяц за один утренний кофе - 4 рубрики, чтобы снимать без выгорания и стабильно получать заявки",
      en: "Create a White gallery carousel: a monthly content plan in one morning coffee - 4 pillars so you can film without burnout and get steady leads",
    },
  },
  "dark-glass": {
    titleEn: "Dark glass",
    lead: {
      ru: "Антрацит, живое фото и полупрозрачная плашка под текст",
      en: "Charcoal, a live photo and a translucent plate for the copy",
    },
    slidesCount: 5,
    prompt: {
      ru: "Собери карусель в стиле «Тёмное стекло»: как дорогой визуал продаёт до того, как ты назвал цену, и как за 15 минут убрать лишний шум из ленты",
      en: "Create a Dark glass carousel: how premium visuals sell before you name the price, and how to clear feed noise in 15 minutes",
    },
  },
  "split-story": {
    titleEn: "Two halves",
    lead: {
      ru: "Сверху чистое фото, снизу матовый фон и чёткий заголовок",
      en: "Clean photo on top, matte field and a sharp title below",
    },
    slidesCount: 5,
    prompt: {
      ru: "Собери карусель в стиле «Две половины»: почему алгоритм любит не частоту, а ясную архитектуру блога - маршрут от первого ролика до подписки",
      en: "Create a Two halves carousel: why the algorithm rewards a clear blog structure over posting frequency, from first reel to follow",
    },
  },
  polaroid: {
    titleEn: "Airy card",
    lead: {
      ru: "Широкие поля, фото-карточка по центру и короткий хук антиквой",
      en: "Wide margins, a centered photo card and a short serif hook",
    },
    slidesCount: 5,
    prompt: {
      ru: "Собери карусель в стиле «Карточка с воздухом»: почему тишина в кадре цепляет сильнее кричащего монтажа - 4 приёма чистого визуала",
      en: "Create an Airy card carousel: why a quiet frame holds attention better than loud editing - 4 clean visual moves",
    },
  },
  magazine: {
    titleEn: "Cover 2026",
    lead: {
      ru: "Полноэкранный портрет, тонкая шапка и крупный заголовок антиквой",
      en: "Full-bleed portrait, a thin header and a large serif title",
    },
    slidesCount: 6,
    prompt: {
      ru: "Собери карусель в стиле «Обложка 2026»: личный бренд, который хочется читать - как упаковать экспертность без шаблонов, пафоса и визуального шума",
      en: "Create a Cover 2026 carousel: a personal brand people want to read - how to package expertise without templates, hype or visual noise",
    },
  },
};

/** 6 фото-стилей генератора «Карусели» для витрины «Контент-завод». Без фиолетового и жёлтого. */
export const CAROUSEL_STYLE_TEMPLATES: readonly CarouselStyleTemplate[] = CAROUSEL_PRESETS.map((preset) => {
  const copy = HUB_COPY[preset.id];
  return {
    id: "carousel-" + preset.id,
    preset: preset.id,
    title: { ru: preset.name, en: copy.titleEn },
    lead: copy.lead,
    badge: {
      ru: "4:5 · " + copy.slidesCount + " слайдов",
      en: "4:5 · " + copy.slidesCount + " slides",
    },
    angle: preset.recommendedAngle,
    palette: preset.palette,
    font: preset.font,
    slidesCount: copy.slidesCount,
    aspect: "4:5",
    previewSrc: preset.previewSrc,
    previewSlides: [
      preset.previewSrc,
      ...Array.from({ length: Math.max(0, copy.slidesCount - 1) }, (_, idx) => `/templates/carousel/${preset.id}-${idx + 2}.webp`),
    ],
    prompt: copy.prompt,
  };
});
