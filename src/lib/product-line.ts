/**
 * Продуктовая линейка xReels - один список для бегущей строки на главной (и для других мест, где нужен полный перечень).
 * Новый продукт добавляй сюда: бегущая строка подхватит его сама.
 * Названия - как в кабинете. soon: true - только для того, что сам интерфейс показывает под замком «Скоро».
 */
export type ProductLineItem = {
  id: string;
  ru: string;
  en: string;
  /** Интерфейс показывает продукт под замком «Скоро». */
  soon?: boolean;
};

export const PRODUCT_LINE: readonly ProductLineItem[] = [
  { id: "oki", ru: "OKI - контент-ассистент", en: "OKI - content assistant" },
  { id: "unpack", ru: "База знаний о тебе", en: "Knowledge base about you" },
  { id: "workshop", ru: "Производство", en: "Workshop" },
  { id: "backing", ru: "Ролики с подложкой", en: "Reels with backing footage" },
  { id: "simple", ru: "Простые ролики", en: "Simple reels" },
  { id: "scenario", ru: "Сценарные ролики", en: "Scenario reels" },
  { id: "content", ru: "Мой контент", en: "My content" },
  { id: "mediaplan", ru: "Медиаплан и автопостинг", en: "Media plan and autoposting" },
  { id: "autopilot", ru: "Автопилот публикации", en: "Publishing autopilot" },
  { id: "stats", ru: "Статистика", en: "Statistics" },
  { id: "keywords", ru: "Кодовые слова", en: "Code words" },
  { id: "telegram", ru: "Чат в Telegram", en: "Chat in Telegram" },
  { id: "mcp", ru: "MCP-подключение", en: "MCP connection" },
  { id: "modules", ru: "Модули", en: "Modules" },
  // Вкладки «Цеха» под замком «Скоро» (src/lib/workshop-products.ts).
  { id: "expert", ru: "Экспертное", en: "Expert", soon: true },
  { id: "cuts", ru: "Нарезка", en: "Cuts", soon: true },
  { id: "trend", ru: "Тренды", en: "Trends", soon: true },
  { id: "neural", ru: "Видео", en: "Video", soon: true },
  { id: "carousels", ru: "Карусели", en: "Carousels" },
];

export const PRODUCT_LINE_SOON: Record<"ru" | "en", string> = { ru: "Скоро", en: "Soon" };
