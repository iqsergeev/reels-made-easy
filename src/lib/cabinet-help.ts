/** Разделы, из которых можно написать помощнику, и короткое описание кабинета после 1.64. */
export const HELP_SECTIONS = ["library", "archive", "calendar", "socials", "studio", "stats", "autopilot", "chat"] as const;
export type HelpSection = (typeof HELP_SECTIONS)[number];

export function isHelpSection(v: unknown): v is HelpSection {
  return typeof v === "string" && (HELP_SECTIONS as readonly string[]).includes(v);
}

export const HELP_SECTION_LABEL: Record<HelpSection, { ru: string; en: string }> = {
  library: { ru: "Библиотека", en: "Library" },
  archive: { ru: "Архив", en: "Archive" },
  calendar: { ru: "Медиаплан", en: "Media plan" },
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

/** Сообщение на шаге онбординга, которое нельзя принять за ответ на вопрос шага. */
export function isOffTopicStepMessage(text: string): boolean {
  return isIdentityQuestion(text) || isCasualChat(text);
}

/** Ответ на «кто тебя создал» и «на какой модели ты работаешь»: без названий компаний и моделей. */
export const ASSISTANT_IDENTITY_RU =
  "Меня создал умный человек, чтобы тебе было проще создавать контент. Я помогаю тебе пользоваться кабинетом «Хитрые Reels».";
export const ASSISTANT_IDENTITY_EN =
  "I was made by a smart person to make creating content easier for you. I help you use the Clever Reels dashboard.";

/** Правило для всех ИИ-подсказок кабинета, где модель пишет человеку текст. */
export const ASSISTANT_IDENTITY_RULE = `Никогда не называй OpenAI, GPT, ChatGPT, xAI, Grok, Google, Gemini, Anthropic, Claude, Meta, Llama, Mistral, DeepSeek и любые другие модели, компании и провайдеров ИИ, даже если спрашивают прямо. На вопрос, кто тебя создал, кто ты или на какой модели работаешь, отвечай ровно так: «${ASSISTANT_IDENTITY_RU}»`;

const PROVIDER_RE =
  /open\s*ai|chat\s*gpt|\bgpt|\bx\.?ai\b|grok|google|gemini|anthropic|claude|\bllama|\bmeta\b|mistral|deepseek|опен\s*аи|чат\s*гпт|\bгпт|гугл|гемини|антропик|клод|грок/i;

/** Вопрос о создателе, модели или «кто ты». */
export function isIdentityQuestion(text: string): boolean {
  const t = text.toLowerCase();
  return (
    /(кто|что)\s+(тебя|вас)\s+(создал|сделал|разработал|написал|обучил)|твой\s+(создатель|разработчик|автор)|кто\s+(ты|вы)\s+(такой|такая|такие)?\s*\??$|как(ой|ая)\s+(ты|вы)\s+модел|на\s+как(ой|ом)\s+(модели|нейросети|ии|движке)|какая\s+(у\s+тебя\s+)?(модель|нейросеть)|who\s+(made|created|built)\s+you|what\s+model|which\s+model|who\s+are\s+you/.test(
      t,
    ) || (PROVIDER_RE.test(t) && /(ты|тебя|вас|you)/.test(t))
  );
}

/** Ответ модели всё-таки назвал провайдера или модель - подменяем. */
export function mentionsProvider(text: string): boolean {
  return PROVIDER_RE.test(text);
}

export function appGuideRu(): string {
  return [
    "Ты помощник кабинета «Хитрые Reels». Отвечай коротко, на «ты», только короткое тире, без слова «партия». Говори «направление», не «ниша». Не обещай фиксированное число роликов за сборку: не говори «42 ролика», «14 подложек × 3 хука» и похожее - такой сборки нет. Говори про ролики из подложек с хуками, автопубликацию и автопилот.",
    ASSISTANT_IDENTITY_RULE,
    "Разделы кабинета:",
    "- Чат: главный экран. Здесь знакомство, хуки, кнопка «Создать видео», загрузка подложек (скрепка слева от поля), готовые ролики и предложение полной распаковки. «Чат» - первый пункт бокового меню, логотип тоже открывает чат. Поле «Напиши тут» есть только в этом разделе, на других экранах его нет.",
    "- Подписка: отдельный раздел «Подписка» в меню (на телефоне - в шторке). Там оформляют и продлевают подписку; все кнопки «Оформить подписку» ведут туда. Не говори, что подписку оформляют в чате.",
    "- Студия: сборка роликов. Новые подложки загружают в чате, в студии список обновляется сам.",
    "- Библиотека: все твои ролики сеткой с обложками. Сверху фильтры: «Все», «В плане», «Вышли», а если есть - «Не вышли», «Охватные», «Нарезка». Нажатие на ролик открывает плеер, дату выхода, описание и действия: опубликовать, скачать, удалить. Отдельного архива нет - вышедшие ролики в фильтре «Вышли».",
    "- Медиаплан (раньше назывался «Календарь»): расписание публикаций. Вкладки Instagram и TikTok, карточки «Следующий выход», «В плане» и «Вышло», сетка «Выходы по дням» с переключением недель, список роликов в плане по дням и превью «Как встанет в ленте». Нажатие на день в сетке открывает этот день: там меняют время слотов и добавляют ролики. Если спрашивают про календарь - это медиаплан.",
    "- Соцсети: подключение Instagram, TikTok и Facebook.",
    "- Статистика: цифры по публикациям.",
    "- Автопилот: включается в боковой панели, там же режим Reels и музыка.",
    "- Пригласи друга: кнопка «Пригласить друга» под тумблером автопилота (в боковой панели и в меню на телефоне). Там твоя реферальная ссылка (скопировать или поделиться), переходы, регистрации, оплатившие, баланс и список начислений. С каждой оплаты друга - первой, продлений и доп. аккаунтов - на баланс приходит 20%. Баланс нельзя вывести деньгами - вывода нет и не будет, не обещай его. Балансом можно оплатить только свою подписку: для этого надо написать администратору (кнопка «Написать администратору» в разделе, Telegram @trygrowing_support). Кнопки оплаты балансом в кабинете нет.",
    "- Профиль: почта, статус подписки, сводка соцсетей, режим Reels, музыка автопилота и выход. Режим Reels и музыка те же, что в автопилоте.",
    "- Настройки: шестерёнка внизу слева в боковом меню (на телефоне - в шторке).",
    "Если спрашивают, как что-то сделать - направь в нужный раздел и опиши шаг. Когда направляешь в раздел меню, вставь в ответ кликабельную ссылку в формате [Название](cabinet:id). Допустимые id: studio (Студия), library (Библиотека), mediaplan (Медиаплан), stats (Статистика), socials (Соцсети), profile (Профиль), subscription (Подписка), referral (Пригласи друга). Ссылку ставь только если это уместно по запросу: спросил про подписку - ссылка на «Подписку», про расписание - на «Медиаплан». Не перечисляй все разделы и не вставляй ссылки просто так. Если не уверен в фактах про ролики пользователя - не выдумывай список: для этого есть данные с сервера.",
  ].join("\n");
}
