/** Разделы, из которых можно написать помощнику, и короткое описание кабинета после 1.64. */
export const HELP_SECTIONS = ["library", "archive", "calendar", "socials", "studio", "stats", "autopilot", "chat"] as const;
export type HelpSection = (typeof HELP_SECTIONS)[number];

export function isHelpSection(v: unknown): v is HelpSection {
  return typeof v === "string" && (HELP_SECTIONS as readonly string[]).includes(v);
}

export const HELP_SECTION_LABEL: Record<HelpSection, { ru: string; en: string }> = {
  library: { ru: "Библиотека", en: "Library" },
  archive: { ru: "Архив", en: "Archive" },
  calendar: { ru: "Календарь", en: "Calendar" },
  socials: { ru: "Соцсети", en: "Socials" },
  studio: { ru: "Студия", en: "Studio" },
  stats: { ru: "Статистика", en: "Stats" },
  autopilot: { ru: "Автопилот", en: "Autopilot" },
  chat: { ru: "Чат", en: "Chat" },
};

export type HelpContext = {
  section: HelpSection;
  calendarDay?: string | null;
  scheduledCount?: number;
  libraryReady?: number;
  libraryArchive?: number;
  socials?: string[];
  autopilotOn?: boolean;
  autopilotMode?: string | null;
};

export type HelpIntent = "help" | "hooks" | "schedule" | "published" | "library";

export type HelpCardItem = {
  id: string;
  time: string;
  hook: string;
  posterUrl: string | null;
  platform: "instagram" | "tiktok" | "facebook" | null;
  handle: string | null;
  day: string | null;
};

export type HelpAnswer =
  | { kind: "text"; text: string }
  | { kind: "cards"; summary: string; items: HelpCardItem[]; more: number; calendarDay?: string | null };

export function isHelpIntent(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (t.includes("?")) return true;
  if (/^(тут|ау|алло|привет|здравствуй|помощь|справка)[!.]*$/i.test(t)) return true;
  return /^(как|что |чем |где |куда |когда|сколько|какие|какой|какая|зачем|почему|можно ли|подскажи|объясни|помоги|how |what |where |when |why |can )/i.test(t);
}


/**
 * Небольшой разговор, проверка связи или реакция, а не ответ на вопрос онбординга.
 * Такие реплики нельзя сохранять как «кто ты» или направление.
 */
export function isCasualChat(text: string): boolean {
  const raw = text.trim();
  if (!raw) return true;
  if (isHelpIntent(raw)) return true;
  const t = raw.replace(/[?!…,]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  if (!t) return true;
  if (
    /^(тут|ау|алло|ало|привет|здравствуй(те)?|хай|хелло|hello|hi|ку|йоу)([ .].*)?$/.test(t)
  )
    return true;
  if (/(как дела|как ты|как жизнь|что нового|как оно|how are you)/.test(t)) return true;
  if (
    /^(да[ ]*)?(здорово|круто|супер|класс|ок|огонь|лол|ага|угу|ясн[оа]|понял[а]?|спасибо|благодарю)([ !.].*)?$/.test(
      t,
    ) &&
    t.length <= 80
  )
    return true;
  return false;
}

export function appGuideRu(): string {
  return [
    "Ты помощник кабинета «Хитрые Reels». Отвечай коротко, на «ты», только короткое тире, без слова «партия». Говори «направление», не «ниша».",
    "Разделы кабинета:",
    "- Чат: главный экран. Здесь знакомство, хуки, кнопка «Создать видео», загрузка подложек (скрепка слева от поля), готовые ролики и подписка. Чата нет в боковом меню: он открывается полем и кнопкой в нижней панели, и это главный экран.",
    "- Студия: сборка роликов. Новые подложки загружают в чате, в студии список обновляется сам.",
    "- Библиотека: готовые ролики. Архив открывается кнопкой «Архив» справа вверху, не отдельным пунктом меню.",
    "- Календарь: расписание публикаций. День открывается из сетки месяца.",
    "- Соцсети: подключение Instagram, TikTok и Facebook.",
    "- Статистика: цифры по публикациям.",
    "- Автопилот: включается в боковой панели, там же режим Reels и музыка.",
    "- Профиль: почта, статус подписки, сводка соцсетей, режим Reels, музыка автопилота и выход. Режим Reels и музыка те же, что в автопилоте.",
    "- Настройки: шестерёнка внизу слева (и в нижней панели разделов).",
    "Если спрашивают, как что-то сделать - направь в нужный раздел и опиши шаг. Если не уверен в фактах про ролики пользователя - не выдумывай список: для этого есть данные с сервера.",
  ].join("\n");
}
