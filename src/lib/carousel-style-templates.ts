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
  aspect: "3:4" | "4:5";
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
  "retro-os": {
    titleEn: "Retro window",
    lead: {
      ru: "Окна Windows 95, проводник со списком, системный диалог с прогресс-баром и финал OKI.txt",
      en: "Windows 95 bevel windows, file explorer list, system dialog with progress bar and OKI.txt finale",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Ретро-окно»: 4 приёма, которые держат внимание от обложки до финального кодового слова",
      en: "Create a Retro window carousel: 4 techniques that hold attention from cover to final keyword",
    },
  },
  "cutout-collage": {
    titleEn: "Cutout collage",
    lead: {
      ru: "Яркий поп-арт фон, фото с белой обводкой, рваная бумага, стикеры, блок До/После и финал CTA",
      en: "Bold pop-art backdrop, white-outlined photo, torn paper, stickers, Before/After and CTA finale",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Вырезной коллаж»: как сделать карусель, которую сохраняют, с примером До и После",
      en: "Create a Cutout collage carousel: how to make a carousel people save, with a Before and After breakdown",
    },
  },
  "cyber-hud": {
    titleEn: "Cyber HUD",
    lead: {
      ru: "Тёмный сканер с прицелом, неоновая телеметрия с полосами, схема-маршрут и экран «ДОСТУП ОТКРЫТ»",
      en: "Dark scanner reticle, neon telemetry bars, node route map and ACCESS GRANTED keyword screen",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Кибер-HUD»: разбор контента под сканером - метрики удержания и маршрут зрителя",
      en: "Create a Cyber HUD carousel: content under the scanner - retention telemetry and viewer route",
    },
  },
  comic: {
    titleEn: "Comic book",
    lead: {
      ru: "Панели с жирной чёрной обводкой, облачка речи, акценты «БАМ!» и взрывная звезда с кодовым словом",
      en: "Bold black-bordered comic panels, speech bubbles, BAM accents and starburst keyword finale",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Комикс»: почему карусель листают мимо и как исправить это в 3 кадра",
      en: "Create a Comic book carousel: why viewers swipe past your carousel and how to fix it in 3 frames",
    },
  },
  "investigation-board": {
    titleEn: "Investigation board",
    lead: {
      ru: "Пробковая доска, фото-улики на кнопках, красная нить, стикеры с мифами и штамп «РАСКРЫТО»",
      en: "Corkboard, pinned photo clues, red string connections, sticky-note myths and SOLVED stamp finale",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Доска расследований»: почему карусели не сохраняют - 3 улики, мифы и главная разгадка",
      en: "Create an Investigation board carousel: why carousels get no saves - 3 clues, myths and the reveal",
    },
  },
  "boarding-pass": {
    titleEn: "Boarding pass",
    lead: {
      ru: "Посадочный талон с перфорацией, визовые штампы маршрута, разворот «Было / Стало» и отрывной корешок",
      en: "Perforated boarding pass, visa stamp route, Before / After spread and tear-off keyword stub",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Билет и штампы»: маршрут от скучных слайдов к высоким сохранениям - Было и Стало",
      en: "Create a Boarding pass carousel: route from dull slides to high saves - Before and After",
    },
  },
  messenger: {
    titleEn: "Messenger chat",
    lead: {
      ru: "Экран чата с пузырями диалога, реакциями, голосовым с расшифровкой и крупным пузырём кодового слова",
      en: "Chat UI with dialog bubbles, reactions, voice note transcript and bold gradient keyword bubble",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Переписка»: разбор вопроса клиента в 4 сообщениях с главным выводом и призывом",
      en: "Create a Messenger chat carousel: answering a client question in 4 messages with key takeaway and CTA",
    },
  },
  "rpg-hero": {
    titleEn: "Hero card",
    lead: {
      ru: "RPG-карточка с золотой рамкой, уровнем, шкалами навыков, картой квеста и легендарной наградой",
      en: "Gold-framed RPG character card, level badge, skill bars, quest map and legendary reward finale",
    },
    slidesCount: 4,
    prompt: {
      ru: "Собери карусель в стиле «Карточка героя»: как прокачать карусель до легендарной - навыки, этапы квеста и награда",
      en: "Create a Hero card carousel: level up your carousel to legendary - skills, quest stages and reward",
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
      ru: "3:4 · " + copy.slidesCount + " слайда",
      en: "3:4 · " + copy.slidesCount + " slides",
    },
    angle: preset.recommendedAngle,
    palette: preset.palette,
    font: preset.font,
    slidesCount: copy.slidesCount,
    aspect: "3:4",
    previewSrc: preset.previewSrc,
    previewSlides: [
      preset.previewSrc,
      ...Array.from({ length: Math.max(0, copy.slidesCount - 1) }, (_, idx) => `/templates/carousel/${preset.id}-${idx + 2}.webp`),
    ],
    prompt: copy.prompt,
  };
});
