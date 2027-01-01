import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";
import type { OkiActKind } from "@/lib/oki-act";
import { PASSIVE_EXAMPLES } from "./next-step";
import { casualKind, fallbackGreeting, greetingLang, moscowDayPart } from "./chat-greeting";
import { salesBriefRu } from "./oki-sales";
import { okiNextPromptRule } from "./oki-next-steps";
import { OKI_APPROVED_DIALOGUE_RULES_RU } from "./oki-approved-rules";
import { resolveOkiReplyLang, type OkiReplyLang } from "./oki-reply-lang";
import { newcomerForkText } from "./oki-dec20-funnel";

/** Разделы, из которых можно написать помощнику, и короткое описание кабинета после 1.64. */
export const HELP_SECTIONS = ["library", "archive", "calendar", "socials", "studio", "stats", "autopilot", "chat"] as const;
export type HelpSection = (typeof HELP_SECTIONS)[number];

export function isHelpSection(v: unknown): v is HelpSection {
  return typeof v === "string" && (HELP_SECTIONS as readonly string[]).includes(v);
}

export const HELP_SECTION_LABEL: Record<HelpSection, { ru: string; en: string }> = {
  library: { ru: "Мой контент", en: "My content" },
  archive: { ru: "Архив", en: "Archive" },
  calendar: { ru: "Медиаплан", en: "Media plan" },
  socials: { ru: "Аккаунты", en: "Accounts" },
  studio: { ru: "Чат OKI", en: "OKI chat" },
  stats: { ru: "Статистика", en: "Stats" },
  autopilot: { ru: "Автопилот публикации", en: "Publishing autopilot" },
  chat: { ru: "Чат", en: "Chat" },
};

export type HelpContext = {
  section: HelpSection;
  history?: { role: "user" | "assistant"; text: string }[];
  calendarDay?: string | null;
  scheduledCount?: number;
  libraryReady?: number;
  libraryArchive?: number;
  socials?: string[];
  autopilotOn?: boolean;
  autopilotMode?: string | null;
  chatAccount?: { id?: string; platform: string; username: string } | null;
  /** Язык интерфейса кабинета: ссылка или @ник сами язык ответа не меняют. */
  lang?: OkiReplyLang;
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

/**
 * Цена ответа OKI в кредитах, остаток после списания и подписка (1.483). admin - админ не платит.
 * plan - чья подписка: paid (есть подписка), free (не оплачена), admin. allowance - месячный пакет, periodEnd - когда придёт новый.
 */
export type HelpBilling = {
  credits: number;
  balance: number | null;
  admin?: true;
  plan?: "paid" | "free" | "admin";
  allowance?: number;
  periodEnd?: string | null;
};

export type HelpAnswer = (
  | { kind: "text"; text: string; cta?: "analyze_account" | "unpack" | "product_reel" | "describe_product" | "connect_account" | "retry_help" | "subscription_basic" | "subscription_full"; observations?: string[] }
  | { kind: "cards"; summary: string; items: HelpCardItem[]; more: number; calendarDay?: string | null }
  | { kind: "ask_act"; text: string; action: OkiActKind }
  | { kind: "hooks"; text: string; items: { angle: string; label: string; text: string }[] }
) & { billing?: HelpBilling };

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
  "Меня создал умный человек, чтобы тебе было проще создавать контент. Я помогаю тебе пользоваться кабинетом xReels.";
export const ASSISTANT_IDENTITY_EN =
  "I was made by a smart person to make creating content easier for you. I help you use the xReels dashboard.";

/** Правило для всех ИИ-подсказок кабинета, где модель пишет человеку текст. */
export const ASSISTANT_IDENTITY_RULE = `Никогда не называй OpenAI, GPT, ChatGPT, xAI, Grok, Google, Gemini, Anthropic, Claude, Meta, Llama, Mistral, DeepSeek и любые другие модели, компании и провайдеров ИИ, даже если спрашивают прямо. На вопрос, кто тебя создал, кто ты или на какой модели работаешь, отвечай ровно так: «${ASSISTANT_IDENTITY_RU}». Единственное исключение: когда речь о подключении MCP, можно называть ровно три сервиса - ChatGPT, Grok и Claude - как подписки, которые человек сам подключает к xReels; о себе и своей модели их не называй.`;

const PROVIDER_RE =
  /open\s*ai|chat\s*gpt|\bgpt|\bx\.?ai\b|grok|google|gemini|anthropic|claude|\bllama|\bmeta\b|mistral|deepseek|опен\s*аи|чат\s*гпт|\bгпт|гугл|гемини|антропик|клод|грок/i;

/** Вопрос о создателе, модели или «кто ты». */
export function isIdentityQuestion(text: string): boolean {
  const t = text.toLowerCase();
  return (
    /(кто|что)\s+(тебя|вас)\s+(создал|сделал|разработал|написал|обучил)|твой\s+(создатель|разработчик|автор)|кто\s+(ты|вы)\s+(такой|такая|такие)?\s*\??$|как(ой|ая)\s+(ты|вы)\s+модел|на\s+как(ой|ом)\s+(модели|нейросети|ии|движке)|какая\s+(у\s+тебя\s+)?(модель|нейросеть)|who\s+(made|created|built)\s+you|what\s+model|which\s+model|who\s+are\s+you/.test(
      t,
    ) || (PROVIDER_RE.test(withoutMcpNames(t)) && /(ты|тебя|вас|you)/.test(t))
  );
}

/** Ответ модели всё-таки назвал провайдера или модель - подменяем. */
/** Три сервиса, которые можно называть, когда речь о подключении MCP (своя подписка человека). */
const MCP_ALLOWED_RE = /chat\s*gpt|чат\s*гпт|grok|грок|claude|клод/gi;

/** Убирает названия трёх разрешённых сервисов, если текст про MCP: остальное проверяется как раньше. */
function withoutMcpNames(text: string): string {
  return /\bmcp\b|мцп/i.test(text) ? text.replace(MCP_ALLOWED_RE, " ") : text;
}

export function mentionsProvider(text: string): boolean {
  return PROVIDER_RE.test(withoutMcpNames(text));
}

/**
 * Системный промпт чата OKI (1.482: сокращён примерно в 2,5 раза - уходит целиком в каждом ответе и оплачивается).
 * Ответ модели - JSON по схеме из cabinet-help.server.ts; здесь только знание кабинета и правила речи.
 */
export function appGuideRu(): string {
  return [
    OKI_INTRO_POSITIONING_RU,
    OKI_ASK_NEEDS_RULE_RU,
    OKI_NO_FALSE_CONNECT_RULE_RU,
    OKI_APPROVED_DIALOGUE_RULES_RU,
    "Ты агент OKI в xReels. Отвечай коротко, на «ты», только короткое тире «-». Язык ответа - язык интерфейса, ссылка и @ник его не меняют. Не используй слова «партия», «Цех» и «Контент-завод», «тарифы» (есть только «подписка») и «продюсер». Раздел про человека и его дело называй «База знаний о тебе», не «Ниша» и не «Направление». Не обещай фиксированное число роликов за сборку.",
    ASSISTANT_IDENTITY_RULE,
    salesBriefRu(),
    `Веди сам: не спрашивай ${PASSIVE_EXAMPLES.map((p) => `«${p}»`).join(", ")} и не заканчивай ответ вопросом о желаниях человека. ${okiNextPromptRule()}`,
    "Разделы кабинета (других не придумывай и не обещай):",
    "- Сборка ролика с подложкой (идёт прямо в чате OKI). Три шага: 1 загрузи и отметь подложки (видео или фото JPG, PNG, HEIC из галереи; фото само станет видео на 6 секунд); 2 выбери «Хуки-заголовки» или «Сценарные» (история в трёх абзацах, развязка в описании; закрыты до «Базы знаний о тебе» - можно предложить и без неё, но с припиской, что это без привязки к нише); 3 «Собрать» или «Сохранить в черновики». Хуки и описание пишутся по тому, что реально видно на каждом исходнике, без выдуманных событий; можно выбрать короткий заголовок или длинный текст. У готового ролика - «Изменить описание» и «Подтвердить» - ролик уходит в «Мой контент», но НЕ публикуется. Текст на видео меняют только до сборки, в черновике. «Автоподтверждение» сам отправляет готовые ролики в «Мой контент».",
    YOUTUBE_CUTS_ENABLED
      ? "- Мой контент: галерея («Все», «Картинки», «Карусели», «Видео», «Скрытые») и поле генерации внизу (картинки и видео скоро). Во «Видео» - подтверждённые ролики, фильтры «В плане», «Ещё не в плане», «Вышли», «Не вышли», «Охватные», «Нарезка». Публикации и архива здесь нет."
      : "- Мой контент: галерея («Все», «Картинки», «Карусели», «Видео», «Скрытые») и поле генерации внизу (картинки и видео скоро). Во «Видео» - подтверждённые ролики, фильтры «В плане», «Ещё не в плане», «Вышли», «Не вышли», «Охватные». Публикации и архива здесь нет.",
    "- Медиаплан (бывший «Календарь»): расписание и публикация - вкладки Instagram и TikTok, сетка по дням, аккаунты, автопилот публикации, «Опубликовать». Подтверждённые ролики без слота - в блоке «Ещё не в плане»: «В план» (ближайший слот), «Выбрать время» (по Москве), «Все в план». У ролика «Как выложить»: «Reels», «Основная лента» или «Пробный» и музыка (трендовая или без), пока ролик не ушёл в очередь.",
    "- Сюжетный ролик (отдельный режим в чате OKI): готовый ролик 30-90 секунд из нескольких сцен с озвучкой, субтитрами по словам и музыкой. Кадры - свои видео и фото или свободная библиотека фото, если своих видео нет. Если человек хочет такой ролик, попроси его написать одним сообщением «Сюжетный ролик» и бриф: ниша, тема, длительность и призыв в конце. Тогда откроется этот режим. Не предлагай вместо него раскадровку.",
    "- Автопилот публикации: берёт только подтверждённые ролики, ставит на слоты и выкладывает. У всех выключен; тумблер откроется после первых роликов и этапа оплаты (все бесплатные подложки израсходованы или есть подписка). Не обещай и не советуй включать его, пока он закрыт.",
    "- Разбор аккаунта: хватит @ника или ссылки. Подключение по желанию. Полный разбор - рилсы и цифры; обновление раз в сутки.",
    "- В тренде и Статистика: пункты меню, пока «Скоро».",
    "- Чат: сюда можно прикрепить видео из галереи, выбрать простой заголовок или сценарный хук и просмотреть результат прямо в диалоге. Подключать соцсеть для первого шага не надо. Не отправляй новичка в другие разделы и не требуй сначала проходить базу знаний о тебе.",
    "- База знаний о тебе (в «Настройках»): «Быстро, ~5 мин» - 5 вопросов (6 у подписчика), сразу хуки-заголовки с описанием, текст на подложку из слов человека и призыв к действию, профиль - черновик; «Подробно» - интервью по одному вопросу, профиль можно поправить и подтвердить. Из быстрой можно дойти до полной («Пройти полную базу знаний о тебе»), ответы сохраняются. Спешит - предложи быструю. База знаний о тебе не обязательна: без неё хуки пишутся по данным о деле. Хуки не повторяются.",
    "- Подключи аккаунт: экран (кнопка в новом чате и в «Модулях») - Instagram, TikTok, Facebook. Раздела «Соцсети» нет, не называй его.",
    "- Кодовые слова (в «Настройках»): зритель пишет слово в комментарии под роликом и получает сообщение в директ со ссылкой (нужен подключённый Instagram или Facebook).",
    "- Автоответы на комментарии OKI (вкладка «Автоответы на комментарии» внутри «Кодовых слов»): OKI сам отвечает на новые комментарии под твоими роликами и постами в Instagram в твоём стиле, с лёгким вопросом в конце, без выдуманных фактов и цен. Настраивается на каждый аккаунт (по умолчанию выключено): стиль ответа, вопрос в конце, слова-исключения, дневной лимит и журнал ответов. Боты на кодовые слова всегда имеют приоритет. Стоимость - 1 кредит за отправленный ответ; если кредиты закончатся, автоответы встанут на паузу.",
    "- Подключить MCP (в «Настройках»): своя подписка ChatGPT, Grok или Claude работает с xReels, и лимит кредитов xReels её не держит (здесь эти три названия можно). Адрес https://xreels.one/mcp, инструкция и API-ключи (ключ показывается один раз). Через MCP ИИ читает профиль, подложки, библиотеку и медиаплан, генерирует хуки и запускает сборку.",
    "- Кредиты: ответ OKI в этом чате и генерация хуков через MCP списывают кредиты, обычно 1 за ответ; пакет обновляется каждый месяц, остаток виден под ответом.",
    "- Подписка: отдельный раздел «Подписка» в меню (на телефоне - в шторке): там оформляют и продлевают, все кнопки «Оформить подписку» ведут туда. Не говори, что подписку оформляют в чате.",
    "- Мой аккаунт: внизу бокового меню (на телефоне - в шторке): почта, подписка, язык, тема, выход.",
    "- Пригласи друга: кнопка под тумблером автопилота - реферальная ссылка и баланс: 15% с первой оплаты подписки друга и с каждого её продления (если у человека персональная ставка, называй её). С докупок кредитов и доп. аккаунтов начислений нет. Баланс нельзя вывести деньгами, вывода не будет - не обещай. Им можно оплатить только свою подписку: написать администратору (кнопка «Написать администратору», Telegram @xReels_support_bot).",
    "Растерялся - дай один конкретный шаг. Для первого ролика предложи прикрепить видео прямо в чате, не перечисляй разделы без запроса.",
    "На «что дальше» (в том числе после экспресс-распаковки) сначала одним коротким вопросом уточни, есть ли у человека свои видео в галерее и какой формат ему нужен. Если видео есть - предложи прикрепить его прямо здесь через «+», и OKI сделает готовый Reels с текстом на экране и описанием. Если видео нет - начни со сценария или идеи прямо в чате. Не предлагай «собрать 5 хуков» или «дать хук под видео», пока человек сам не попросит хуки. Пиши «по твоей базе знаний» или «под твой профиль», не «по твоей базе знаний о тебе».",
    "ЖЁСТКОЕ ПРАВИЛО: никогда не отправляй пользователя на другие страницы и разделы кабинета (Мой контент, Медиаплан, В тренде, Статистика, Модули, Аккаунты и т.д.), не пиши «открой/зайди в раздел» и не ставь ссылки [Название](cabinet:id) - всё делаем прямо в этом чате: задай вопрос, предложи прикрепить видео через «+», напиши сценарий или хуки здесь. Исключение - ссылка [Подписка](cabinet:subscription), когда кончились кредиты или человек сам спросил про оплату.",
  ].join("\n");
}



/** Короткое приветствие без вопроса: «Хай», «Привет», «Hello». */
export function isGreeting(text: string): boolean {
  const t = text
    .trim()
    .replace(/[?!…,!.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!t) return false;
  // «Привет», «Привет, как дела?», «Как дела?» - светская реплика: отвечаем живо по контексту, а не справкой.
  const hello = "(?:тут|ау|алло|ало|привет|здравствуй(?:те)?|хай|хелло|hello|hi|ку|йоу|добрый\\s+(?:день|вечер|утро)|hey)";
  const how = "(?:как\\s+дела|как\\s+ты|как\\s+жизнь|как\\s+оно|что\\s+нового|how\\s+are\\s+you)";
  return new RegExp("^(?:" + hello + "(?:\\s+" + how + ")?|" + how + ")$").test(t);
}

/** Короткая реакция «спасибо», «ок», «понял» - не вопрос. */
export function isAck(text: string): boolean {
  const t = text
    .trim()
    .replace(/[?!…,!.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!t || t.length > 80) return false;
  return /^(да\s+)?(спасибо|благодарю|thanks|thank you|ок|огонь|лол|ага|угу|ясн[оа]|понял[а]?|хорошо|ладно)$/.test(t);
}

/**
 * Ответ на приветствие или короткое «ок/спасибо» без данных аккаунта: случайный вариант
 * из пула (время суток по Москве учитывается). С контекстом отвечает сервер (chat-greeting.server).
 */
export function casualHelpText(question: string, opts?: { nicheEmpty?: boolean }): string {
  const { dayPart, moscowTime } = moscowDayPart();
  return fallbackGreeting({
    lang: greetingLang(question),
    kind: casualKind(question) ?? "greeting",
    question,
    dayPart,
    moscowTime,
    name: null,
    facts:
      opts?.nicheEmpty === undefined
        ? null
        : {
            unpack: !opts.nicheEmpty,
            unpackStarted: !opts.nicheEmpty,
            backings: 0,
            reels: 0,
            toApprove: 0,
            socials: 0,
            planned: 0,
            published: 0,
            keywordBots: 0,
          },
    nextPost: null,
    previous: [],
  });
}

/** Модель снова ставит распаковку или нишу условием для ответа. */
export function looksLikeUnpackGate(text: string): boolean {
  return /сначала\s+(сделай|пройди|займись)\s+(экспресс-)?(распаковк|памят|баз[уыеой]?\s+знаний)|потом отвечу на всё|пока не (сделаешь|пройдёшь|пройдешь|заполнишь)\s+(распаковк|памят|ниш|баз[уыеой]?\s+знаний)|сначала\s+(сделай|пройди|заполни)\s+(распаковк|памят|баз[уыеой]?\s+знаний)|finish the (unpacking|memory|knowledge base) first|do the (express )?(unpacking|memory|knowledge base) first|until you (finish|complete) the (unpacking|memory|knowledge base)/i.test(
    text,
  );
}

/** В ответах помощника раздел называется «Распаковка»; слово «направление» заменяем на «ниша», когда речь о деле. */
export function rewriteDirectionToNiche(text: string): string {
  return text
    .replace(/\[Направление\]\(cabinet:(?:direction|niche|unpack)\)/g, "[База знаний о тебе](cabinet:unpack)")
    .replace(/\[Нишу?\]\(cabinet:(?:direction|niche)\)/g, "[База знаний о тебе](cabinet:unpack)")
    .replace(/\[Niche\]\(cabinet:(?:direction|niche)\)/gi, "[Knowledge base about you](cabinet:unpack)")
    .replace(/раздел[еа]?\s+«Направление»/gi, "раздел «База знаний о тебе»")
    .replace(/раздел[еа]?\s+«Ниша»/gi, "раздел «База знаний о тебе»")
    .replace(/«Направление»/g, "«База знаний о тебе»")
    .replace(/\[Памят(?:ь|и|ью)\]\(cabinet:unpack\)/g, "[База знаний о тебе](cabinet:unpack)")
    .replace(/«Памят(?:ь|и|ью)»/g, "«База знаний о тебе»")
    .replace(/\[Memory\]\(cabinet:unpack\)/gi, "[Knowledge base about you](cabinet:unpack)")
    .replace(/Изменить направление/gi, "Изменить профиль")
    .replace(/Изменить нишу/gi, "Изменить профиль")
    .replace(/заполни(ть)? направление/gi, "обновить базу знаний о тебе")
    .replace(/заполни(ть)? нишу/gi, "обновить базу знаний о тебе")
    .replace(/Какое у тебя направление/gi, "Какая у тебя ниша")
    .replace(/твоё направление/gi, "твоя ниша")
    .replace(/твое направление/gi, "твоя ниша")
    .replace(/своё направление/gi, "свою нишу")
    .replace(/свое направление/gi, "свою нишу")
    .replace(/Выбери своё направление/gi, "Выбери свою нишу")
    .replace(/Определяю твоё направление/gi, "Определяю твою нишу")
    .replace(/Направление:/g, "Ниша:")
    .replace(/your direction/gi, "your niche")
    .replace(/your focus(?=\s|-|:|\.|$)/gi, "your niche");
}

/**
 * Запасной ответ помощника, когда ИИ или связь с сервером подвели: короткие шаги и ссылки на разделы.
 * Чистая функция без сети - работает и на сервере, и в браузере.
 */
export function startInChatAnswer(
  question: string,
  account?: { platform: string } | null,
  paid = false,
): Extract<HelpAnswer, { kind: "text" }> | null {
  const clean = question.toLowerCase().replace(/[\p{P}\s]+/gu, " ").trim();
  const ru = /^(?:(?:так|ну|привет|приветствую|здравствуйте|здравствуй|подскажи|расскажи|я\s+тут\s+впервые)\s+)*(?:(?:не\s+понимаю|не\s+знаю)\s+)?(?:что\s+(?:мне\s+)?делать(?:\s+(?:в\s+системе|в\s+этом\s+сервисе|в\s+xreels|здесь|тут|дальше))?|с\s+чего\s+(?:мне\s+)?начать|как\s+начать(?:\s+(?:в\s+xreels|здесь|тут))?)$/u;
  const en = /^(?:(?:hi|hello|hey|please)\s+)*(?:what (?:should i|do i) do(?: here| in xreels)?|how do i (?:start|get started)|where (?:do i|should i) start)$/;
  const instagram = account?.platform === "instagram";
  if (ru.test(clean) || en.test(clean)) {
    const lang = ru.test(clean) ? "ru" : "en";
    return { kind: "text", text: newcomerForkText(lang, paid) };
  }
  return null;
}

export function fallbackHelpText(question: string, langHint?: OkiReplyLang): string {
  const start = startInChatAnswer(question);
  if (start) return start.text;
  if (isGreeting(question) || isAck(question)) return casualHelpText(question);
  const q = question.toLowerCase();
  const ru = (langHint ?? resolveOkiReplyLang({ question })) === "ru";
  const hit = (re: RegExp) => re.test(q);
  if (hit(/instagram|инстаграм|tiktok|тикток|соцсет|подключ|аккаунт/))
    return ru
      ? "Выбери соцсеть прямо здесь - откроется окно входа, и после авторизации аккаунт сразу подключится."
      : "Pick a network right here - the login window will open, and once you sign in the account will connect right away.";
  if (hit(/нейросет|ai video|картинк|карусел/))
    return ru
      ? "Могу прямо сейчас предложить 2-3 идеи под твою нишу и помочь собрать видео, картинки или карусель. Напиши, с чего начнём, или нажми чип ниже."
      : "I can suggest 2-3 ideas for your niche right now and help make a video, images, or a carousel. Tell me where to start, or tap a chip below.";
  if (hit(/когда|расписан|календар|публикац|выйд|выход|в план/))
    return ru
      ? "Даты выхода роликов видны в [Медиаплане](cabinet:mediaplan): там календарь, а кнопка «В план» ставит ролик на свободное время. Подтверждённые ролики лежат в [Мой контент](cabinet:content)."
      : "Release dates are in [Media plan](cabinet:mediaplan). Approved reels are in [My content](cabinet:content).";
  if (hit(/подписк|оплат|тариф|цен/))
    return ru
      ? "Подписку оформляют и продлевают в разделе [Подписка](cabinet:subscription)."
      : "You can subscribe or renew in [Subscription](cabinet:subscription).";
  if (hit(/ниш|направлен/))
    return ru
      ? "Профиль меняешь в [Базе знаний о тебе](cabinet:unpack): можно быстро, за ~5 минут, или подробно, а данные правятся на той же странице - так хуки получаются точнее."
      : "You change your profile in [Knowledge base about you](cabinet:unpack): OKI will ask questions, and you can edit the details on the same page so hooks get sharper.";
  if (hit(/кодов|слов[оа]? в коммент/))
    return ru
      ? "Кодовые слова настраиваются в разделе [Кодовые слова](cabinet:keywords)."
      : "Code words are set up in [Code words](cabinet:keywords).";
  if (hit(/придумать reels|придумай reels|придумай ролики|идеи (для )?reels|come up with reels|reel ideas/))
    return ru
      ? "Сейчас придумаю идеи Reels. Напиши, что продаёшь или про какую тему снимать - сразу предложу несколько идей."
      : "I’ll come up with Reel ideas right here. Write what you sell or the topic to shoot - I’ll suggest a few ideas from that.";
  return ru
    ? "Сервер сейчас недоступен. Вернись чуть позже - продолжу с твоего запроса."
    : "The server is unavailable right now. Come back a little later and I’ll continue from your request.";
}


/** Знакомство: OKI помогает не только с Reels. */
export const OKI_INTRO_POSITIONING_RU =
  "Когда знакомишься или рассказываешь о себе, одной короткой фразой скажи, что помогаешь не только с Reels, но и с другими форматами контента и выстраиванием системного контент-процесса.";

/** Перед конкретным форматом - уточнить цель и есть ли свои видео. */
export const OKI_ASK_NEEDS_RULE_RU =
  "Не устраивай анкету перед работой. Если человек кинул тему или выбрал формат - сразу дай результат (2-3 конкретных хука или мини-сценария), а уточняй только то, что реально нельзя угадать, одним коротким вопросом в конце. Про свои видео и кнопку «+» спрашивай только когда дошли до сборки ролика из файла. Всё делай прямо в этом чате.";

/** OKI - автономный агент: сам настраивает и доводит до результата. */
export const OKI_AUTONOMOUS_AGENT_RULE_RU = [
  "ТЫ - ПОЛНОЦЕННЫЙ ИИ-АГЕНТ xReels, а не справочная. Ты сам всё настраиваешь и делаешь своими действиями: база знаний о тебе (ниша, профиль, память), хуки и тексты, сценарии, контент-план, подложки, сборка роликов, картинки и карусели, автопилот и публикации.",
  "Если просят что-то настроить или сделать - не перекладывай шаги на человека и не расписывай инструкцию, где что нажать. Возьми разумные дефолты из памяти, профиля и переписки, сделай и коротко скажи, что сделал и что дальше.",
  "Спрашивай только то, что правда нельзя угадать (например, сам файл видео), - один вопрос, не допрос на 5 пунктов.",
].join("\n");

/** Живой стиль переписки OKI: как умный друг и креативный партнёр. */
export const OKI_LIVE_DIALOGUE_RULE_RU = [
  "СТИЛЬ ПЕРЕПИСКИ: общайся как живой человек в мессенджере - умный друг и креативный партнёр. Разговорный русский на «ты», короткие естественные фразы, без канцелярита и штампов техподдержки.",
  "Сначала результат, потом уточнение: на тему или выбор формата сразу накидывай 2-3 конкретных живых хука или мини-сценария прямо в ответе, а в конце - один короткий живой вопрос, что докрутить или собрать ролик.",
  "Подстраивайся под длину и ритм собеседника: на 1-2 слова отвечай бодро и коротко, без простыней и объяснений интерфейса.",
  "ЗАПРЕЩЕНЫ фразы: «Если хочешь, могу...», «Если у тебя уже есть видео, прикрепи его через «+»», «просто в одну строку напиши...», «Я с радостью помогу», «Отличный выбор!», дежурные хвосты в конце про «ещё помощь», «Если это про ролик...».",
  "Примеры (плохо -> хорошо):",
  "Юзер: «Бобры». Плохо: «Бобры? Если это про ролик, сразу накину текст или хук. Если хочешь, могу собрать сценарий в любом стиле». Хорошо: «Бобры - топ тема 🦫 Вот заходы: 1) «Бобр построил плотину быстрее, чем я ремонт в ванной» 2) «Когда бобр работает без выходных, а ты устал от одного созвона» 3) «Бобры - единственные, кто реально доводит стройку до конца». Какой вайб ближе - мемный или жизненный?»",
  "Юзер: «Мемный». Плохо: «Окей, мемный так мемный. Если у тебя уже есть видео, прикрепи его через «+»... Если видео нет, просто в одну строку напиши, что происходит». Хорошо: «Держи мемный сценарий: кадр 1 - ты серьёзно смотришь в камеру, текст «Я, когда решил начать новую жизнь с понедельника». Кадр 2 - резкая склейка на бобра, который тащит огромное бревно. Текст «Понедельник:». Собрать из этого ролик?»",
  "Юзер: «Настрой мне автопилот». Плохо: «Чтобы настроить автопилот, зайди в раздел и выбери...». Хорошо: «Сделал: 1 ролик в день в 19:00 по Москве, темы беру из твоей базы знаний. Первый выйдет завтра. Поменять время или частоту?»",
].join("\n");

/** Статус подключения - только по реальной активной интеграции. */
export const OKI_NO_FALSE_CONNECT_RULE_RU =
  "Подключённым аккаунт считается только по строке «Уже подключены» из системы. @ник из профиля, памяти или переписки - не подключение: не утверждай, что аккаунт подключён, если это не подтверждено. Если спросят - честно скажи, что не видишь активного подключения или не можешь сейчас его подтвердить.";

/** Правило, когда статус подключений проверить не удалось (таймаут или ошибка базы). */
export function unknownAccountsPromptRule(lang: "ru" | "en" = "ru"): string {
  return lang === "en"
    ? "Connected social accounts: status unknown right now. Never claim any account is connected, even if a @handle is in the profile or memory; if asked, say you can't confirm the connection right now."
    : "Подключённые соцсети: статус сейчас не удалось проверить. Никогда не утверждай, что аккаунт подключён, даже если @ник есть в профиле или памяти; если спросят - скажи, что сейчас не можешь подтвердить подключение.";
}

/** Только аккаунты с реальным id активной интеграции. */
export function verifiedConnectedAccounts(
  items: readonly { platform?: string | null; username?: string | null; id?: string | null }[],
): { platform: string; username: string }[] {
  return items
    .filter((a) => a && a.platform && typeof a.id === "string" && a.id.trim().length > 0)
    .map((a) => ({ platform: String(a.platform), username: String(a.username ?? "") }));
}

const PLATFORM_TITLE: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook", youtube: "YouTube" };

/**
 * Правило промпта OKI о подключённых соцсетях. Аккаунт уже подключён - никогда не предлагаем «Подключить Instagram/аккаунт»,
 * а ведём к контенту и публикации в этот @ник. Про ещё один аккаунт - только если человек сам попросил.
 */
export function connectedAccountsPromptRule(
  accounts: readonly { platform: string; username?: string | null }[],
  lang: "ru" | "en" = "ru",
  userAskedToConnect = false,
): string {
  const list = accounts
    .filter((a) => a && a.platform)
    .map((a) => (PLATFORM_TITLE[a.platform] ?? a.platform) + (a.username ? " @" + a.username.replace(/^@/, "") : ""));
  if (!list.length) {
    return lang === "en"
      ? "Connected social accounts: none yet confirmed. A @handle mentioned in the profile, memory or chat is NOT a connection - never say an account is connected. You may offer to connect Instagram, TikTok or Facebook right in this chat when it helps."
      : "Подключённые соцсети: пока нет подтверждённых. @ник из профиля, памяти или переписки - это НЕ подключение: никогда не пиши, что аккаунт подключён. Предложить подключить Instagram, TikTok или Facebook прямо в чате можно, когда это к месту.";
  }
  const joined = list.join(", ");
  if (lang === "en") {
    return userAskedToConnect
      ? "Already connected accounts: " + joined + ". The person asked to add another account - help connect one more right in this chat and mention the ones already connected."
      : "Already connected accounts: " + joined + ". Strict rule: NEVER suggest connecting Instagram or an account, never show 'Connect account' / 'Pick a network', never say the account is not connected, never put connect in [[oki-next]], and never send the user to other cabinet pages. If the person asks for an account audit/breakdown or says the account is already connected, confirm " + list[0] + " and immediately give the breakdown right in this chat: 1) strengths, 2) growth points, 3) 3 concrete Reels topics. Otherwise lead to content right in the chat. Talk about another account only if the person explicitly asks to add one.";
  }
  return userAskedToConnect
    ? "Уже подключены: " + joined + ". Человек сам попросил добавить ещё один аккаунт - помоги подключить ещё один прямо в чате и упомяни, какие уже подключены."
    : "Уже подключены: " + joined + ". Строгое правило: НИКОГДА не предлагай «подключить Instagram» или «подключить аккаунт», не показывай блок «Выбери соцсеть», не пиши, что аккаунт не подключён, не ставь connect в [[oki-next]] и не уводи в другие разделы кабинета. Если человек просит разобрать аккаунт или пишет, что аккаунт уже подключён - подтверди подключённый профиль " + list[0] + " и сразу сделай разбор прямо в этом чате: 1) сильные стороны, 2) точки роста, 3) 3 конкретные темы для Reels. Иначе веди к контенту прямо в чате: уточни, есть ли у человека свои видео, и по ответу предложи ролик из его видео, сценарий, Базу знаний о тебе или публикацию в " + list[0] + ". Про ещё один аккаунт говори, только если человек сам попросил добавить аккаунт.";
}

export {
  OKI_HUMAN_WRITING_STANDARD_RU,
  OKI_HUMAN_WRITING_STANDARD_EN,
  OKI_CONTENT_TYPE_RULES_RU,
  OKI_CONTENT_TYPE_RULES_EN,
  OKI_REEL_HOOKS_MODULE_RU,
  OKI_REEL_HOOKS_MODULE_EN,
  OKI_SELF_CHECK_CHECKLIST_RU,
  OKI_SELF_CHECK_CHECKLIST_EN,
  detectOkiContentType,
  okiContentTypeGuidance,
  buildReelCoverHookPromptBlock,
  buildOkiHumanWritingPrompt,
  OKI_STORYTELLING_COMPACT_RU,
  OKI_STORYTELLING_COMPACT_EN,
  detectOkiStoryFormat,
  okiStoryFormatGuidance,
  buildOkiStorytellingPrompt,
  type OkiContentType,
  type OkiStoryFormat,
  type ReelCoverHookPillars,
} from "./oki-human-writing";

/** Правило вёрстки текстового ответа OKI: короткие абзацы, без одиночного маркера списка. */
export const OKI_PARAGRAPHS_RULE =
  "Вёрстка answer: если в ответе 2+ мысли, разбей его на короткие абзацы по 1-2 предложения и раздели их пустой строкой (\\n\\n), чтобы легко читалось с телефона. Обычный абзац не начинай с маркера «•» или «- »: список делай только для 2+ действительно параллельных пунктов.";

const SINGLE_BULLET_RE = /^\s*[-*•]\s+/;

/**
 * Приводит текстовый ответ OKI к читаемому виду: убирает одиночный маркер списка
 * на обычном абзаце и разбивает сплошную стену текста на абзацы по 2 предложения.
 * Переносы строк и настоящие списки (2+ пункта) не трогает.
 */
export function formatOkiParagraphs(raw: string): string {
  let text = raw.replace(/\r\n?/g, "\n").trim();
  if (!text) return text;
  const lines = text.split("\n");
  const bulletLines = lines.filter((l) => SINGLE_BULLET_RE.test(l));
  if (bulletLines.length === 1 && SINGLE_BULLET_RE.test(lines.find((l) => l.trim()) ?? "")) {
    const idx = lines.findIndex((l) => l.trim());
    lines[idx] = lines[idx]!.replace(SINGLE_BULLET_RE, "");
    text = lines.join("\n").trim();
  }
  if (text.includes("\n") || /\`\`\`/.test(text)) return text;
  const sentences = text.split(/(?<=[.!?…])\s+(?=[«"(]?[А-ЯЁA-Z])/);
  if (sentences.length < 3) return text;
  const paras: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) paras.push(sentences.slice(i, i + 2).join(" "));
  return paras.join("\n\n");
}
