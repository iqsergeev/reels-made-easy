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

/** 4 слайда превью на каждый шаблон: обложка, 2 разных внутренних слайда, финал с кодовым словом. */
const HUB_COPY: Record<CarouselPresetId, HubCopy> = {
  editorial: {
    titleEn: "Editorial spread",
    lead: {
      ru: "Шапка издания, антиква с курсивом, фото + 2 колонки, цитата и финал с кодовым словом",
      en: "Magazine masthead, serif + italic accent, photo + 2 columns, quote and keyword CTA",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Журнальный разворот»: почему тебя смотрят, но не запоминают, и как первые 2 секунды удерживают зрителя",
      en: "Create an Editorial spread carousel: why people watch you but forget you, and how the first 2 seconds hold attention",
    },
  },
  "dark-cinema": {
    titleEn: "Dark cinema",
    lead: {
      ru: "Виньетка, красный акцент, таймкод, контактный лист из 3 кадров и красная плашка CTA",
      en: "Vignette, red accent, timecode, 3-frame contact sheet and red CTA banner",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Тёмное кино»: почему твой рилс не цепляет и какие 3 кадра держат удержание до конца",
      en: "Create a Dark cinema carousel: why your reel fails to hook and 3 frames that hold retention to the end",
    },
  },
  "iphone-notes": {
    titleEn: "Phone note",
    lead: {
      ru: "Экран заметок телефона с жёлтым акцентом, чек-листом, выделением маркером и кодовым словом",
      en: "Native phone notes UI with yellow accent, checklist, highlighter and keyword CTA",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Заметка в телефоне»: чек-лист проверки рилса перед публикацией, чтобы не терять зрителя на 2-й секунде",
      en: "Create a Phone note carousel: pre-publish checklist so you stop losing viewers at second 2",
    },
  },
  newspaper: {
    titleEn: "Newspaper clipping",
    lead: {
      ru: "Газетная шапка, колонки, ч/б фото, вырезка на скотче и финальное купонное объявление",
      en: "Newspaper masthead, columns, B&W photo, taped clipping and final coupon ad",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Газетная вырезка»: мифы и факты о монтаже и почему однообразные слайды пролистывают",
      en: "Create a Newspaper clipping carousel: myths and facts about editing and why repetitive slides get skipped",
    },
  },
  "swiss-poster": {
    titleEn: "Swiss poster",
    lead: {
      ru: "Сетка, гигантские номера 01-05, чередование светлых и красных слайдов, контрастный финал",
      en: "Grid, giant numbers 01-05, alternating light and bold red slides, high-contrast finale",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Швейцарский плакат»: 5 ошибок в рилсах, которые ты повторяешь, с разбором «так не надо / так лучше»",
      en: "Create a Swiss poster carousel: 5 reel mistakes you keep repeating with do/don't breakdown",
    },
  },
  seamless: {
    titleEn: "Seamless ribbon",
    lead: {
      ru: "Тёплая панорама со сквозной дорогой через стыки слайдов, фото-карточками и финалом",
      en: "Warm panorama with a continuous road across slide seams, photo cards and CTA finish",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Бесшовная лента»: один путь из 4 шагов от идеи в заметках до готовой публикации",
      en: "Create a Seamless ribbon carousel: one 4-step journey from a raw note to a published post",
    },
  },
  "seamless-ribbon": {
    titleEn: "Crimson Thread",
    lead: {
      ru: "Студийный тёплый фон, сквозная бордовая лента через стыки, формула «X, а не Y» и бант в финале",
      en: "Warm studio backdrop, continuous crimson rope across seams, 'X, not Y' contrast and bow CTA finale",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери бесшовную карусель в стиле «Сквозная нить» по формуле «X, а не Y»: система вместо хаоса в блоге, спокойный темп, живой стиль и кодовое слово OKI в финале",
      en: "Create a Crimson Thread seamless carousel using the 'X, not Y' formula: system over chaos in content, calm pace, clear positioning and OKI keyword CTA",
    },
  },
  scrapbook: {
    titleEn: "Scrapbook",
    lead: {
      ru: "Полароиды под углом, скотч, стикеры, рукописные заголовки и финальная записка",
      en: "Tilted polaroids, washi tape, stickers, handwritten headings and final note card",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Скрапбук»: личный дневник рилсов - как снимать живые кадры без идеализации и выгорания",
      en: "Create a Scrapbook carousel: personal reels diary - how to film authentic clips without perfectionism",
    },
  },
  bento: {
    titleEn: "Bento cards",
    lead: {
      ru: "Модульная бенто-сетка с иконками, блоком «До / После», чек-листом и финальной карточкой",
      en: "Modular bento grid with icons, Before / After block, checklist and keyword finale card",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Карточки-схемы»: как собрать карусель как схему - До/После, чек-лист и порядок сборки",
      en: "Create a Bento cards carousel: how to structure a carousel like a system - Before/After, checklist and flow",
    },
  },
};

/** 8 утверждённых шаблонов каруселей для витрины в «Новом чате» и редакторе каруселей. */
export const CAROUSEL_STYLE_TEMPLATES: readonly CarouselStyleTemplate[] = CAROUSEL_PRESETS.map((preset) => {
  const copy = HUB_COPY[preset.id];
  return {
    id: "carousel-" + preset.id,
    preset: preset.id,
    title: { ru: preset.name, en: copy.titleEn },
    lead: copy.lead,
    badge: {
      ru: "4:5 · " + copy.slidesCount + " слайда",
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
