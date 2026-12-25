import type { AngleId, FontId, PaletteId } from "./carousel";

export const CAROUSEL_PRESET_IDS = [
  "editorial",
  "dark-cinema",
  "iphone-notes",
  "newspaper",
  "swiss-poster",
  "seamless",
  "seamless-ribbon",
  "scrapbook",
  "bento",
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
  /** Набор фото для чередования на разных слайдах без повторов. */
  photoPool: readonly string[];
  sample: {
    label: string;
    title: string;
    subtitle: string;
    cta: string;
    username: string;
  };
};

/** 8 утверждённых шаблонов каруселей xReels (1080x1350, 4:5) с автоподстройкой обложки, чередованием слайдов и финалом CTA. */
export const CAROUSEL_PRESETS: readonly CarouselPresetMeta[] = [
  {
    id: "editorial",
    name: "Журнальный разворот",
    shortTag: "Антиква и колонки",
    description: "Шапка издания, антиква с курсивным акцентом, чередование разворота с 2 колонками и тёмной цитаты, финал с кодовым словом.",
    bestFor: "Личный бренд, экспертные разборы, истории",
    recommendedAngle: "story",
    palette: "snow",
    font: "serif",
    swatchBg: "#F2ECE1",
    swatchAccent: "#B83C24",
    previewSrc: "/templates/carousel/editorial.webp",
    defaultPhotoFile: "08-fashion-editorial.jpg",
    photoPool: ["08-fashion-editorial.jpg", "05-lifestyle.jpg", "01-expert-portrait.jpg", "07-modern-arch.jpg"],
    sample: {
      label: "ЛИЧНЫЙ БРЕНД",
      title: "Почему тебя смотрят, но не запоминают",
      subtitle: "Первые 2 секунды решают, останется ли зритель до конца ролика",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
  {
    id: "dark-cinema",
    name: "Тёмное кино",
    shortTag: "Кадр и таймкод",
    description: "Виньетка, красный акцент, таймкод, чередование кадров с крупным номером и контактного листа из 3 сцен, красная плашка CTA.",
    bestFor: "Хуки, разборы ошибок, сильные манифесты",
    recommendedAngle: "mistakes",
    palette: "night",
    font: "narrow",
    swatchBg: "#070707",
    swatchAccent: "#E8262D",
    previewSrc: "/templates/carousel/dark-cinema.webp",
    defaultPhotoFile: "01-expert-portrait.jpg",
    photoPool: ["01-expert-portrait.jpg", "06-studio-macro.jpg", "08-fashion-editorial.jpg", "07-modern-arch.jpg"],
    sample: {
      label: "СЦЕНА 01 · ДУБЛЬ 03",
      title: "Почему твой рилс не цепляет",
      subtitle: "Начинай не с приветствия, а с живого конфликта или результата",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
  {
    id: "iphone-notes",
    name: "Заметка в телефоне",
    shortTag: "Личная заметка",
    description: "Нативный экран заметок телефона с жёлтым акцентом, чек-листом, выделением маркером и финальной карточкой кодового слова.",
    bestFor: "Чек-листы, личные списки, пошаговые правила",
    recommendedAngle: "checklist",
    palette: "snow",
    font: "inter",
    swatchBg: "#FFFFFF",
    swatchAccent: "#E0A800",
    previewSrc: "/templates/carousel/iphone-notes.webp",
    defaultPhotoFile: "05-lifestyle.jpg",
    photoPool: ["05-lifestyle.jpg", "14-clean-minimalism.jpg", "07-modern-arch.jpg", "01-expert-portrait.jpg"],
    sample: {
      label: "ЛИЧНЫЕ ЗАМЕТКИ",
      title: "Как перестать терять зрителя на 2-й секунде",
      subtitle: "Записал после разбора 40 рилсов: дело в первой фразе и первом кадре",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
  {
    id: "newspaper",
    name: "Газетная вырезка",
    shortTag: "Колонки и врезка",
    description: "Газетная шапка, две колонки, ч/б фото, вырезка «Миф и Факт» на скотче и финальное купонное объявление.",
    bestFor: "Мифы и факты, разборы трендов, аналитика",
    recommendedAngle: "myths",
    palette: "snow",
    font: "serif",
    swatchBg: "#E9E2D2",
    swatchAccent: "#1A1A1A",
    previewSrc: "/templates/carousel/newspaper.webp",
    defaultPhotoFile: "01-expert-portrait.jpg",
    photoPool: ["01-expert-portrait.jpg", "06-studio-macro.jpg", "05-lifestyle.jpg", "08-fashion-editorial.jpg"],
    sample: {
      label: "XREELS TIMES",
      title: "Рилсы стали скучными. Вот почему",
      subtitle: "Разобрали 100 роликов экспертов и нашли, почему зритель листает дальше",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
  {
    id: "swiss-poster",
    name: "Швейцарский плакат",
    shortTag: "Сетка и цифры",
    description: "Строгая модульная сетка, гигантские номера 01-05, чередование светлых и ярко-красных слайдов, контрастный тёмный финал.",
    bestFor: "Подборки ошибок, пошаговые алгоритмы, цифры",
    recommendedAngle: "mistakes",
    palette: "snow",
    font: "inter",
    swatchBg: "#F1F0EC",
    swatchAccent: "#E63329",
    previewSrc: "/templates/carousel/swiss-poster.webp",
    defaultPhotoFile: "07-modern-arch.jpg",
    photoPool: ["07-modern-arch.jpg", "14-clean-minimalism.jpg", "06-studio-macro.jpg", "01-expert-portrait.jpg"],
    sample: {
      label: "ПЛАКАТ № 05",
      title: "5 ошибок в рилсах, которые ты повторяешь",
      subtitle: "Разбор по пунктам: проверь себя на каждом слайде и сохрани последний",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
  {
    id: "seamless",
    name: "Бесшовная лента",
    shortTag: "Сквозная дорога",
    description: "Тёплая панорама со сквозной дорогой через стыки слайдов, фото-карточками на маршруте и финальной точкой с кодовым словом.",
    bestFor: "Маршруты по шагам, сторителлинг, путь клиента",
    recommendedAngle: "steps",
    palette: "snow",
    font: "inter",
    swatchBg: "#F8F1E4",
    swatchAccent: "#E8553A",
    previewSrc: "/templates/carousel/seamless.webp",
    defaultPhotoFile: "05-lifestyle.jpg",
    photoPool: ["05-lifestyle.jpg", "08-fashion-editorial.jpg", "14-clean-minimalism.jpg", "07-modern-arch.jpg"],
    sample: {
      label: "ОТ ИДЕИ ДО ПУБЛИКАЦИИ",
      title: "Один путь. Четыре шага.",
      subtitle: "Как ролик проходит путь от мысли в заметках до готовой публикации",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
  {
    id: "seamless-ribbon",
    name: "Сквозная нить",
    shortTag: "Бордовая лента",
    description: "Тёплый студийный фон, шрифт Onest, непрерывная бордовая верёвка через стыки всех слайдов, формула «X, а не Y» и финал с бантом.",
    bestFor: "Контрастные идеи, подборки, ценности, личный бренд",
    recommendedAngle: "story",
    palette: "snow",
    font: "inter",
    swatchBg: "#D3C6C0",
    swatchAccent: "#5A2624",
    previewSrc: "/templates/carousel/seamless-ribbon.webp",
    defaultPhotoFile: "14-clean-minimalism.jpg",
    photoPool: ["14-clean-minimalism.jpg", "08-fashion-editorial.jpg", "05-lifestyle.jpg", "07-modern-arch.jpg"],
    sample: {
      label: "СИСТЕМА КОНТЕНТА",
      title: "СИСТЕМА, А НЕ ХАОС",
      subtitle: "Как вести блог спокойно и собирать заявки каждый день",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
  {
    id: "scrapbook",
    name: "Скрапбук",
    shortTag: "Полароиды и скотч",
    description: "Полароиды под углом, бумажный скотч, стикеры, рукописные заголовки и финальная записка на крафтовом фоне.",
    bestFor: "Лайфстайл, личные дневники, тёплые истории",
    recommendedAngle: "story",
    palette: "snow",
    font: "serif",
    swatchBg: "#EFE3CF",
    swatchAccent: "#D44D38",
    previewSrc: "/templates/carousel/scrapbook.webp",
    defaultPhotoFile: "08-fashion-editorial.jpg",
    photoPool: ["08-fashion-editorial.jpg", "05-lifestyle.jpg", "14-clean-minimalism.jpg", "01-expert-portrait.jpg"],
    sample: {
      label: "ДНЕВНИК РИЛСОВ",
      title: "Мой маленький дневник рилсов",
      subtitle: "Как я перестал снимать «для галочки» и начал ловить живые кадры",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
  {
    id: "bento",
    name: "Карточки-схемы",
    shortTag: "Бенто-сетка",
    description: "Модульная бенто-сетка с иконками, блоком «До / После», чек-листом с маршрутом и контрастной финальной карточкой кодового слова.",
    bestFor: "Системы, сравнения До/После, чек-листы, схемы",
    recommendedAngle: "compare",
    palette: "snow",
    font: "inter",
    swatchBg: "#F3F1EA",
    swatchAccent: "#1F6B4A",
    previewSrc: "/templates/carousel/bento.webp",
    defaultPhotoFile: "14-clean-minimalism.jpg",
    photoPool: ["14-clean-minimalism.jpg", "07-modern-arch.jpg", "05-lifestyle.jpg", "06-studio-macro.jpg"],
    sample: {
      label: "СХЕМА КАРУСЕЛИ",
      title: "Собери карусель как схему, а не набор слайдов",
      subtitle: "Обложка с хуком, одна мысль на слайд, ритм и финал с кодовым словом",
      cta: "OKI",
      username: "@xreels.one",
    },
  },
];

const PRESET_MAP: Record<CarouselPresetId, CarouselPresetMeta> = Object.fromEntries(
  CAROUSEL_PRESETS.map((p) => [p.id, p]),
) as Record<CarouselPresetId, CarouselPresetMeta>;

const LEGACY_PRESET_MAP: Record<string, CarouselPresetId> = {
  "01-editorial": "editorial",
  "02-dark-cinema": "dark-cinema",
  "03-iphone-notes": "iphone-notes",
  "04-newspaper": "newspaper",
  "05-swiss-poster": "swiss-poster",
  "06-seamless": "seamless",
  "07-scrapbook": "scrapbook",
  "08-bento": "bento",
  "clean-frame": "iphone-notes",
  "dark-glass": "dark-cinema",
  "split-story": "bento",
  polaroid: "scrapbook",
  magazine: "editorial",
  swiss: "swiss-poster",
  "minimal-light": "iphone-notes",
  noir: "dark-cinema",
  "mesh-gradient": "seamless",
  "photo-story": "editorial",
  "bold-poster": "swiss-poster",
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
