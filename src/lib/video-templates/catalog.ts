/**
 * Клиентский каталог 1-клик видео-шаблонов и стоимость сборки в кредитах.
 * В клиентских текстах не упоминаем сторонние движки и библиотеки.
 */
export const VIDEO_TEMPLATE_RENDER_CREDITS = 15;

export interface VideoTemplateCatalogEntry {
  id: string;
  credits: number;
  title: { ru: string; en: string };
  badge: { ru: string; en: string };
  description: { ru: string; en: string };
  supportsHookTitle: boolean;
  defaultHookTitle: { ru: string; en: string };
}

export const VIDEO_TEMPLATE_CATALOG: VideoTemplateCatalogEntry[] = [
  {
    id: "walk_talk_3d_bold_v1",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "Прогулка и 3D-титры",
      en: "Walk & Talk 3D",
    },
    badge: {
      ru: "Хит для экспертов",
      en: "Creator pick",
    },
    description: {
      ru: "Динамичный 9:16 с плавным наездом камеры, крупными пословными титрами и чистым звуком.",
      en: "Dynamic 9:16 edit with subtle zoom, bold word-synced captions, and balanced audio.",
    },
    supportsHookTitle: false,
    defaultHookTitle: { ru: "", en: "" },
  },
  {
    id: "kostya-montazh-01",
    credits: VIDEO_TEMPLATE_RENDER_CREDITS,
    title: {
      ru: "Динамичный монтаж",
      en: "Dynamic Reels Edit",
    },
    badge: {
      ru: "С выезжающим заголовком",
      en: "With sliding title",
    },
    description: {
      ru: "Вертикальный ролик 9:16 с выезжающим заголовком на старте, пословными субтитрами ниже лица и уникализацией.",
      en: "Vertical 9:16 reel with a sliding intro title, below-chin word captions, and unique export.",
    },
    supportsHookTitle: true,
    defaultHookTitle: { ru: "КАК ЭТО РАБОТАЕТ", en: "HOW IT WORKS" },
  },
];

export function findCatalogTemplate(id: string): VideoTemplateCatalogEntry | undefined {
  return VIDEO_TEMPLATE_CATALOG.find((item) => item.id === id);
}
