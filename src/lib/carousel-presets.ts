import type { AngleId, FontId, PaletteId } from "./carousel";

export const CAROUSEL_PRESET_IDS = [
  "editorial",
  "swiss",
  "minimal-light",
  "noir",
  "mesh-gradient",
  "photo-story",
  "bold-poster",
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
  sample: {
    label: string;
    title: string;
    subtitle: string;
    cta: string;
    username: string;
  };
};

/** 8 курируемых стилей каруселей xReels (1080x1350, 4:5). Без фиолетового и жёлтого. */
export const CAROUSEL_PRESETS: readonly CarouselPresetMeta[] = [
  {
    id: "editorial",
    name: "Журнал",
    shortTag: "Антиква и бумага",
    description: "Тёплая кремовая бумага, крупная антиква, тонкие линейки, номер слайда и аккуратный колонтитул.",
    bestFor: "Экспертные разборы, истории, личный бренд",
    recommendedAngle: "story",
    palette: "snow",
    font: "serif",
    swatchBg: "#F6F1E9",
    swatchAccent: "#B83B28",
    previewSrc: "/templates/carousel/editorial.jpg",
    sample: {
      label: "РЕДАКЦИЯ",
      title: "Почему 9 из 10 рилс закрывают на 3-й секунде",
      subtitle: "Разбираем три ошибки первого кадра, из-за которых зритель уходит, даже если тема сильная.",
      cta: "Сохранить выпуск",
      username: "@xreels.one",
    },
  },
  {
    id: "swiss",
    name: "Швейцарская сетка",
    shortTag: "Чёткая сетка",
    description: "Чистая модульная сетка, жирный гротеск, строгие разделители и акцентный красный на светлом фоне.",
    bestFor: "Системные гайды, правила, списки",
    recommendedAngle: "steps",
    palette: "snow",
    font: "inter",
    swatchBg: "#F5F5F3",
    swatchAccent: "#DC2626",
    previewSrc: "/templates/carousel/swiss.jpg",
    sample: {
      label: "СИСТЕМА",
      title: "Формула охватов: 4 шага к ролику на 100К",
      subtitle: "Чёткая структура сценария, которую ты можешь повторять в каждой нише без выгорания.",
      cta: "Забрать схему",
      username: "@xreels.one",
    },
  },
  {
    id: "minimal-light",
    name: "Светлый минимализм",
    shortTag: "Максимум воздуха",
    description: "Чистый светлый фон, строгая типографика, тонкие рамки и спокойный бирюзовый акцент.",
    bestFor: "Чек-листы, советы, понятные памятки",
    recommendedAngle: "checklist",
    palette: "snow",
    font: "inter",
    swatchBg: "#FAFAFA",
    swatchAccent: "#0D9488",
    previewSrc: "/templates/carousel/minimal-light.jpg",
    sample: {
      label: "ЧЕК-ЛИСТ",
      title: "7 привычек контента, который приносит заявки",
      subtitle: "Никакой воды и лишнего шума - только простые действия перед каждой публикацией.",
      cta: "Сохранить себе",
      username: "@xreels.one",
    },
  },
  {
    id: "noir",
    name: "Нуар",
    shortTag: "Глубокий графит",
    description: "Глубокий графитовый фон, контрастный белый текст, выразительный красный акцент и крупная типографика.",
    bestFor: "Острые тезисы, мифы и факты, манифесты",
    recommendedAngle: "myths",
    palette: "night",
    font: "inter",
    swatchBg: "#0E0E10",
    swatchAccent: "#E11D48",
    previewSrc: "/templates/carousel/noir.jpg",
    sample: {
      label: "МИФ И ФАКТ",
      title: "Алгоритм не режет охваты - их режет скучный старт",
      subtitle: "Почему идеальный свет не спасёт ролик, если зритель не понял ценность за 2 секунды.",
      cta: "Читать дальше",
      username: "@xreels.one",
    },
  },
  {
    id: "mesh-gradient",
    name: "Океан-градиент",
    shortTag: "Стекло и глубина",
    description: "Глубокий сапфирово-бирюзовый градиент с мягким свечением и полупрозрачной стеклянной карточкой.",
    bestFor: "Продуктовые анонсы, технологии, кейсы",
    recommendedAngle: "steps",
    palette: "ocean",
    font: "inter",
    swatchBg: "#092942",
    swatchAccent: "#14B8A6",
    previewSrc: "/templates/carousel/mesh-gradient.jpg",
    sample: {
      label: "РАЗБОР",
      title: "Как собрать контент-завод на 30 роликов за вечер",
      subtitle: "Пошаговый маршрут от идеи до готовых сценариев, обложек и автопостинга.",
      cta: "Попробовать",
      username: "@xreels.one",
    },
  },
  {
    id: "photo-story",
    name: "Фото-история",
    shortTag: "Киношный кадр",
    description: "Полноэкранный атмосферный фон или нейро-фото с киношным тёмным градиентом снизу под крупный текст.",
    bestFor: "Личные истории, закулисье, сторителлинг",
    recommendedAngle: "story",
    palette: "graphite",
    font: "serif",
    swatchBg: "#132938",
    swatchAccent: "#C26D4A",
    previewSrc: "/templates/carousel/photo-story.jpg",
    sample: {
      label: "ИСТОРИЯ",
      title: "Как один честный ролик привёл 4200 подписчиков",
      subtitle: "Без студии, без команды и без рекламы - только живой разговор и правильный ритм.",
      cta: "Листай историю",
      username: "@xreels.one",
    },
  },
  {
    id: "bold-poster",
    name: "Крупный плакат",
    shortTag: "Гигантский хук",
    description: "Максимальный контраст, гигантские цифры и заголовки-хуки в смелой плакатной подаче.",
    bestFor: "Ошибки новичков, провокации, громкие цифры",
    recommendedAngle: "mistakes",
    palette: "graphite",
    font: "narrow",
    swatchBg: "#0B0D10",
    swatchAccent: "#E11D48",
    previewSrc: "/templates/carousel/bold-poster.jpg",
    sample: {
      label: "ОШИБКИ",
      title: "5 ФРАЗ, КОТОРЫЕ УБИВАЮТ ПРОДАЖИ В РИЛС",
      subtitle: "Проверь свои последние 3 ролика - если есть хотя бы одна, ты теряешь половину заявок.",
      cta: "Смотреть все 5",
      username: "@xreels.one",
    },
  },
  {
    id: "bento",
    name: "Бенто-разбор",
    shortTag: "Карточки и цифры",
    description: "Модульные карточки с ключевыми цифрами, чек-листом и структурой «До / После» на одном слайде.",
    bestFor: "Сравнения «До / После», метрики, кейсы",
    recommendedAngle: "compare",
    palette: "forest",
    font: "inter",
    swatchBg: "#F2F4F7",
    swatchAccent: "#059669",
    previewSrc: "/templates/carousel/bento.jpg",
    sample: {
      label: "ДО / ПОСЛЕ",
      title: "Один и тот же ролик - разница в 14 раз по охватам",
      subtitle: "- До: общий старт и 1 200 просмотров\n- После: конкретный хук и 17 400 просмотров",
      cta: "Разбор внутри",
      username: "@xreels.one",
    },
  },
];

const PRESET_MAP: Record<CarouselPresetId, CarouselPresetMeta> = Object.fromEntries(
  CAROUSEL_PRESETS.map((p) => [p.id, p]),
) as Record<CarouselPresetId, CarouselPresetMeta>;

export function isCarouselPresetId(v: unknown): v is CarouselPresetId {
  return typeof v === "string" && (CAROUSEL_PRESET_IDS as readonly string[]).includes(v);
}

export function getCarouselPreset(id?: CarouselPresetId | null): CarouselPresetMeta {
  if (id && isCarouselPresetId(id)) return PRESET_MAP[id];
  return PRESET_MAP.editorial;
}
