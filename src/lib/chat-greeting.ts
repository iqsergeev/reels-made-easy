/**
 * Живое приветствие помощника в «Чате» (и в боте) на короткие реплики «Тут?», «Привет», «Ау».
 *
 * Раньше такие реплики обходили модель и получали одну и ту же заготовку
 * «Привет! Спрашивай что угодно про платформу…» (casualHelpText). Теперь ответ пишет модель
 * по контексту: время суток по Москве, имя, что уже сделано, ближайшая публикация, прошлые ответы.
 * Если модель не успела за ~4 с или ответила плохо - берём случайный вариант из пула под шаг человека.
 *
 * Чистая логика без сети: выбор шага, пулы запасных ответов, проверка ответа модели, промпт.
 */
import { hasChatSectionLink, resolveChatSectionId } from "./cabinet-chat-links";
import { sanitizeDashes } from "./hook-text";
import { PASSIVE_PHRASES } from "./next-step";
import { isAck, isGreeting, looksLikeUnpackGate, mentionsProvider } from "./cabinet-help";
import { resolveOkiReplyLang } from "./oki-reply-lang";

export type GreetingLang = "ru" | "en";
export type DayPart = "morning" | "day" | "evening" | "night";

/** Шаг человека: что ему логичнее всего сделать дальше. */
export type GreetingStep =
  "backings" | "build" | "approve" | "socials" | "schedule" | "next_post" | "keywords" | "stats";

export type GreetingFacts = {
  /** Распаковка пройдена (профиль собран или подтверждён). */
  unpack: boolean;
  /** Распаковка начата, но не закончена. */
  unpackStarted: boolean;
  backings: number;
  reels: number;
  toApprove: number;
  socials: number;
  planned: number;
  published: number;
  keywordBots: number;
};

export type GreetingContext = {
  lang: GreetingLang;
  kind: "greeting" | "ack";
  question: string;
  dayPart: DayPart;
  /** Время по Москве, «23:40». */
  moscowTime: string;
  name: string | null;
  facts: GreetingFacts | null;
  /** Ближайшая публикация в графике, уже словами: «завтра, 8 дек., 19:00». */
  nextPost: string | null;
  /** Прошлые ответы помощника на короткие реплики - чтобы не повторяться. */
  previous: string[];
  /** Можно ли упомянуть время суток: решают на сервере (иногда, и не два раза подряд). */
  allowDayPart?: boolean;
};

export function greetingLang(question: string, uiLang?: GreetingLang | null): GreetingLang {
  return resolveOkiReplyLang({ question, uiLang: uiLang ?? null });
}

export function moscowDayPart(now = new Date()): { dayPart: DayPart; moscowTime: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "12") % 24;
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const dayPart: DayPart =
    hour >= 5 && hour < 12
      ? "morning"
      : hour >= 12 && hour < 18
        ? "day"
        : hour >= 18 && hour < 23
          ? "evening"
          : "night";
  return { dayPart, moscowTime: `${String(hour).padStart(2, "0")}:${minute}` };
}

/** Имя для обращения: одно слово, буквы и дефис, без почты и ников. */
export function cleanFirstName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const first = raw.trim().split(/\s+/)[0] ?? "";
  if (!/^[\p{L}][\p{L}-]{1,24}$/u.test(first)) return null;
  return first[0]!.toUpperCase() + first.slice(1);
}

export function greetingStep(f: GreetingFacts | null): GreetingStep {
  if (!f) return "backings";
  if (f.backings === 0) return "backings";
  if (f.reels === 0) return "build";
  if (f.toApprove > 0) return "approve";
  if (f.socials === 0) return "socials";
  if (f.planned === 0 && f.published === 0) return "schedule";
  if (f.planned > 0) return "next_post";
  if (f.keywordBots === 0) return "keywords";
  return "stats";
}

const HELLO: Record<GreetingLang, Record<DayPart, string>> = {
  ru: {
    morning: "Доброе утро",
    day: "Добрый день",
    evening: "Добрый вечер",
    night: "Доброй ночи",
  },
  en: { morning: "Good morning", day: "Good afternoon", evening: "Good evening", night: "Hi" },
};

type Vars = { hello: string; name: string; when: string; unpack: string };

type Pool = Record<GreetingStep, string[]>;

/**
 * Запасные ответы. {hello} - приветствие по времени суток: стоит только в одном варианте на шаг,
 * остальные зачины разные и без времени суток. В каждом варианте есть ссылка [Раздел](cabinet:id).
 */
const POOL_RU: Pool = {
  backings: [
    "Я тут{name}! Для первого ролика нужна подложка - видео, где ты в кадре. Загрузи его в [Контент-завод](cabinet:studio), и начнём.",
    "На связи{name}! Давай сразу к делу: открой [Контент-завод](cabinet:studio) и добавь пару своих видео из галереи.",
    "А вот и я{name}. С чего начнём? Предлагаю [Контент-завод](cabinet:studio) - туда загружаются видео, из которых собираются ролики.",
    "Тут-тут{name}! {unpack}Можно стартовать с [Контент-завода](cabinet:studio): выбери видео, где ты в кадре, и нажми «Собрать».",
    "Слушаю{name}! Хочешь первый ролик уже сегодня? Всё начинается в [Контент-заводе](cabinet:studio) - загрузи туда видео с собой.",
    "Привет{name}! У меня есть план: загляни в [Контент-завод](cabinet:studio), загрузи видео, где ты в кадре, и собери ролик в пару кликов.",
    "{hello}{name}! Я на месте. Загляни в [Контент-завод](cabinet:studio) - там загружают видео для роликов.",
  ],
  build: [
    "Я тут{name}! Подложки уже лежат в [Контент-заводе](cabinet:studio) - выбери их и нажми «Собрать».",
    "На связи{name}! Твои видео ждут своего часа. Соберём первый ролик в [Контент-заводе](cabinet:studio)?",
    "Ага, здесь{name}. Подложки на месте, осталось одно нажатие - «Собрать» в [Контент-заводе](cabinet:studio).",
    "Слушаю{name}! Видео загружены, так что пора превращать их в ролики: [Контент-завод](cabinet:studio), кнопка «Собрать».",
    "Привет{name}! Давай сделаем из твоих подложек первый ролик - это в [Контент-заводе](cabinet:studio).",
    "{hello}{name}! Я на месте. Собери первый ролик в [Контент-заводе](cabinet:studio) - выбери подложки и нажми «Собрать».",
  ],
  approve: [
    "Я тут{name}! В [Контент-заводе](cabinet:studio) тебя ждут готовые ролики - посмотри и нажми «Подтвердить».",
    "На связи{name}! Свежие ролики собраны и ждут твоей проверки в [Контент-заводе](cabinet:studio).",
    "А вот и я{name}. Самое время глянуть новые ролики в [Контент-заводе](cabinet:studio) и подтвердить понравившиеся.",
    "Слушаю{name}! Подтверждённые ролики уходят в [Мой контент](cabinet:content) - проверь их в [Контент-заводе](cabinet:studio).",
    "Привет{name}! У тебя есть ролики на проверке. Открой [Контент-завод](cabinet:studio) и выбери, какие оставить.",
    "{hello}{name}! Я на месте. Загляни в [Контент-завод](cabinet:studio) - там готовые ролики ждут «Подтвердить».",
  ],
  socials: [
    "Я тут{name}! Ролики уже есть - подключи Instagram или TikTok кнопкой [Подключи аккаунт](cabinet:socials), и они будут выходить сами.",
    "На связи{name}! Осталось подключить свой аккаунт: [Подключи аккаунт](cabinet:socials).",
    "Ага, здесь{name}. Чтобы не выкладывать ролики вручную, нажми [Подключи аккаунт](cabinet:socials).",
    "Слушаю{name}! Следующий шаг - аккаунт: нажми [Подключи аккаунт](cabinet:socials), и ролики можно ставить в график.",
    "Привет{name}! Ролики готовы, но аккаунт ещё не подключён. Подключим - [Подключи аккаунт](cabinet:socials)?",
    "{hello}{name}! Я на месте. Подключи Instagram или TikTok: [Подключи аккаунт](cabinet:socials) - дальше ролики будут выходить по графику.",
  ],
  schedule: [
    "Я тут{name}! Поставь подтверждённые ролики в план: [Медиаплан](cabinet:mediaplan), кнопка «В план».",
    "На связи{name}! В графике пока пусто. Открой [Медиаплан](cabinet:mediaplan) и выбери время для роликов.",
    "А вот и я{name}. Давай расставим ролики по дням в [Медиаплане](cabinet:mediaplan) - регулярные выходы дают больше охватов.",
    "Слушаю{name}! Следующий шаг - график: в [Медиаплане](cabinet:mediaplan) выбери ролик и нажми «В план».",
    "Привет{name}! Аккаунт подключён, ролики есть - осталось разложить их по календарю в [Медиаплане](cabinet:mediaplan).",
    "{hello}{name}! Я на месте. Загляни в [Медиаплан](cabinet:mediaplan) и поставь ролики на удобное время.",
  ],
  next_post: [
    "Я тут{name}! Ближайшая публикация - {when}, всё видно в [Медиаплане](cabinet:mediaplan).",
    "На связи{name}! По графику следующий ролик выйдет {when}. Если хочешь что-то поменять - это в [Медиаплане](cabinet:mediaplan).",
    "Ага, здесь{name}. Ближайший выход по плану - {when}. Пока ждём, можно добавить свежие подложки в [Контент-заводе](cabinet:studio).",
    "Слушаю{name}! Следующая публикация стоит на {when} - проверь её в [Медиаплане](cabinet:mediaplan).",
    "Привет{name}! Твой следующий ролик выйдет {when}. Загляни в [Медиаплан](cabinet:mediaplan), там весь график.",
    "{hello}{name}! Я на месте. Ближайшая публикация - {when}, она в [Медиаплане](cabinet:mediaplan).",
  ],
  keywords: [
    "Я тут{name}! Можно настроить [Кодовые слова](cabinet:keywords), чтобы зрители получали ответ в комментариях.",
    "На связи{name}! Хочешь больше заявок с роликов? Попробуй [Кодовые слова](cabinet:keywords) - зритель пишет слово, бот отвечает.",
    "А вот и я{name}. Следующая идея - [Кодовые слова](cabinet:keywords): одно слово в ролике, и зритель получает твой ответ.",
    "Слушаю{name}! Загляни в [Кодовые слова](cabinet:keywords) - так комментарии под роликами превращаются в диалог.",
    "Привет{name}! Ролики уже в графике. Добавим к ним [Кодовые слова](cabinet:keywords)?",
    "{hello}{name}! Я на месте. Посмотри [Кодовые слова](cabinet:keywords) - зритель пишет слово и сразу получает ответ.",
  ],
  stats: [
    "Я тут{name}! Загляни в [Статистику](cabinet:stats) - там видно, какие ролики зашли лучше.",
    "На связи{name}! Всё уже крутится. Посмотри [Статистику](cabinet:stats) и напиши, какие ролики понравились - разберём вместе.",
    "Ага, здесь{name}. Самое время свериться с [Статистикой](cabinet:stats): какие ролики набрали больше охватов?",
    "Слушаю{name}! Хочешь свежих кадров? Добавь 2-3 новые подложки в [Контент-заводе](cabinet:studio) - ролики станут разнообразнее.",
    "Привет{name}! Давай посмотрим, что работает лучше: [Статистика](cabinet:stats) покажет охваты вышедших роликов.",
    "{hello}{name}! Я на месте. Открой [Статистику](cabinet:stats) - там охваты вышедших роликов.",
  ],
};

const POOL_EN: Pool = {
  backings: [
    "I'm here{name}! For your first reel you need a clip where you are on camera. Upload it in the [Workshop](cabinet:studio).",
    "Right here{name}! Let's get going: open the [Workshop](cabinet:studio) and add a couple of your videos.",
    "Here I am{name}. Where do we start? I suggest the [Workshop](cabinet:studio) - that's where clips go.",
    "Yep, here{name}! Start in the [Workshop](cabinet:studio): pick a video where you are on camera and press Build.",
    "Listening{name}! Want your first reel today? It all starts in the [Workshop](cabinet:studio).",
    "{hello}{name}! I'm around. Take a look at the [Workshop](cabinet:studio) - that's where clips are uploaded.",
  ],
  build: [
    "I'm here{name}! Your clips are in the [Workshop](cabinet:studio) - pick them and press Build.",
    "Right here{name}! Your videos are waiting. Shall we build your first reel in the [Workshop](cabinet:studio)?",
    "Here I am{name}. Clips are ready, one click left - Build in the [Workshop](cabinet:studio).",
    "Listening{name}! Time to turn your clips into reels: [Workshop](cabinet:studio), Build button.",
    "{hello}{name}! I'm around. Build your first reel in the [Workshop](cabinet:studio).",
  ],
  approve: [
    "I'm here{name}! Ready reels are waiting for your Confirm in the [Workshop](cabinet:studio).",
    "Right here{name}! Fresh reels are built and waiting for review in the [Workshop](cabinet:studio).",
    "Here I am{name}. Time to check new reels in the [Workshop](cabinet:studio).",
    "Listening{name}! Confirmed reels go to the [My content](cabinet:content) - review them in the [Workshop](cabinet:studio).",
    "{hello}{name}! I'm around. Open the [Workshop](cabinet:studio) to confirm ready reels.",
  ],
  socials: [
    "I'm here{name}! You have reels - connect Instagram or TikTok via [Connect account](cabinet:socials).",
    "Right here{name}! Next: connect your account via [Connect account](cabinet:socials).",
    "Here I am{name}. Connect a social account via [Connect account](cabinet:socials) to skip manual posting.",
    "Listening{name}! Reels are ready, but no account is connected. Let's do it via [Connect account](cabinet:socials).",
    "{hello}{name}! I'm around. Connect Instagram or TikTok via [Connect account](cabinet:socials).",
  ],
  schedule: [
    "I'm here{name}! Put confirmed reels into the plan: [Media plan](cabinet:mediaplan).",
    "Right here{name}! The schedule is empty. Open [Media plan](cabinet:mediaplan) and pick a time.",
    "Here I am{name}. Let's spread reels across days in [Media plan](cabinet:mediaplan).",
    "Listening{name}! Next step: the schedule in [Media plan](cabinet:mediaplan).",
    "{hello}{name}! I'm around. Check [Media plan](cabinet:mediaplan) and plan your reels.",
  ],
  next_post: [
    "I'm here{name}! Next publication: {when}, see [Media plan](cabinet:mediaplan).",
    "Right here{name}! The next reel goes out {when}. Change anything in [Media plan](cabinet:mediaplan).",
    "Here I am{name}. Next planned post: {when}.",
    "Listening{name}! The next publication is set for {when} - see [Media plan](cabinet:mediaplan).",
    "{hello}{name}! I'm around. Next publication: {when}, in [Media plan](cabinet:mediaplan).",
  ],
  keywords: [
    "I'm here{name}! Set up [Code words](cabinet:keywords) so viewers get a reply in comments.",
    "Right here{name}! Want more leads from reels? Try [Code words](cabinet:keywords).",
    "Here I am{name}. Next idea: [Code words](cabinet:keywords).",
    "Listening{name}! Take a look at [Code words](cabinet:keywords).",
    "{hello}{name}! I'm around. Check [Code words](cabinet:keywords).",
  ],
  stats: [
    "I'm here{name}! Check [Stats](cabinet:stats) to see which reels did best.",
    "Right here{name}! Everything is running. Look at [Stats](cabinet:stats).",
    "Here I am{name}. Time to check [Stats](cabinet:stats).",
    "Listening{name}! Add 2-3 fresh clips in the [Workshop](cabinet:studio) for more variety.",
    "{hello}{name}! I'm around. Open [Stats](cabinet:stats) to see reach.",
  ],
};

const ACK_RU = [
  "Всегда пожалуйста{name}! {next}",
  "Рад, что пригодилось{name}. {next}",
  "Отлично{name}! {next}",
  "Договорились{name}. {next}",
];
const ACK_EN = [
  "You're welcome{name}! {next}",
  "Glad it helped{name}. {next}",
  "Great{name}! {next}",
  "Deal{name}. {next}",
];

const NEXT_HINT_RU: Record<GreetingStep, string> = {
  backings: "Дальше - подложки в [Контент-заводе](cabinet:studio).",
  build: "Дальше - собрать ролик в [Контент-заводе](cabinet:studio).",
  approve: "Дальше - проверить готовые ролики в [Контент-заводе](cabinet:studio).",
  socials: "Дальше - подключить аккаунт: [Подключи аккаунт](cabinet:socials).",
  schedule: "Дальше - поставить ролики в план в [Медиаплане](cabinet:mediaplan).",
  next_post: "Ближайшая публикация - {when}, она в [Медиаплане](cabinet:mediaplan).",
  keywords: "Дальше можно настроить [Кодовые слова](cabinet:keywords).",
  stats: "Загляни в [Статистику](cabinet:stats) - посмотрим, что зашло лучше.",
};
const NEXT_HINT_EN: Record<GreetingStep, string> = {
  backings: "Next: clips in the [Workshop](cabinet:studio).",
  build: "Next: build a reel in the [Workshop](cabinet:studio).",
  approve: "Next: review ready reels in the [Workshop](cabinet:studio).",
  socials: "Next: connect your account via [Connect account](cabinet:socials).",
  schedule: "Next: plan reels in [Media plan](cabinet:mediaplan).",
  next_post: "Next publication: {when}, in [Media plan](cabinet:mediaplan).",
  keywords: "Next you can set up [Code words](cabinet:keywords).",
  stats: "Check [Stats](cabinet:stats) to see what did best.",
};

function fill(t: string, v: Vars): string {
  return t
    .replace(/\{hello\}/g, v.hello)
    .replace(/\{name\}/g, v.name)
    .replace(/\{when\}/g, v.when)
    .replace(/\{unpack\}/g, v.unpack)
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();
}

function vars(ctx: GreetingContext): Vars {
  const ru = ctx.lang === "ru";
  const f = ctx.facts;
  let unpack = "";
  if (f && !f.unpack) {
    unpack = f.unpackStarted
      ? ru
        ? "Базу знаний о тебе можно продолжить в любой момент."
        : ""
      : ru
        ? "Если захочешь хуки точнее, пройди [База знаний о тебе](cabinet:unpack) - это по желанию."
        : "";
  }
  return {
    hello: HELLO[ctx.lang][ctx.dayPart],
    name: ctx.name ? `, ${ctx.name}` : "",
    when: ctx.nextPost ?? (ru ? "скоро" : "soon"),
    unpack,
  };
}

function norm(t: string): string {
  return t
    .toLowerCase()
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Похоже ли на один из прошлых ответов (совпадение целиком или почти). */
export function repeatsPrevious(text: string, previous: readonly string[]): boolean {
  const a = norm(text);
  return previous.some((p) => {
    const b = norm(p);
    return b === a || (b.length > 30 && (a.includes(b) || b.includes(a)));
  });
}

/** Зачин ответа: первые три слова без имени и без разметки ссылок. */
export function openingKey(text: string, name?: string | null): string {
  let words = norm(text).split(" ").filter(Boolean);
  if (name) {
    const n = norm(name);
    words = words.filter((w) => w !== n);
  }
  return words.slice(0, 3).join(" ");
}

/** Начинается ли ответ так же, как один из прошлых (первые три слова совпадают). */
export function repeatsOpening(
  text: string,
  previous: readonly string[],
  name?: string | null,
): boolean {
  const key = openingKey(text, name);
  if (!key) return false;
  return previous.some((p) => openingKey(p, name) === key);
}

const DAYPART_WORDS_RE =
  /(^|[^\p{L}])(утр[оа]|утром|день|дн[её]м|вечер[ае]?|вечером|ноч[ьи]|ночью|ночная|ночной|смене|morning|afternoon|evening|night)([^\p{L}]|$)/iu;

/** Упоминает ли текст время суток. */
export function mentionsDayPart(text: string): boolean {
  return DAYPART_WORDS_RE.test(text);
}

/** Можно ли в этот раз упомянуть время суток: примерно каждый четвёртый раз и не подряд. */
export function allowDayPartFor(
  previous: readonly string[],
  rnd: () => number = Math.random,
): boolean {
  const last = previous.at(-1);
  if (last && mentionsDayPart(last)) return false;
  return rnd() < 0.25;
}

/**
 * Приводит ссылки на разделы к формату, который чат делает кликабельным: [Название](cabinet:id).
 * Чинит частые варианты модели: полные ссылки на /cabinet?section=…, пробелы, заголовок в скобках,
 * жирный внутри подписи, полноширинные скобки, 【】.
 */
export function normalizeSectionLinks(text: string): string {
  let out = text
    .replace(/［/g, "[")
    .replace(/］/g, "]")
    .replace(/【([^】\n]+)】\s*[（(]([^)）\n]+)[)）]/g, "[$1]($2)")
    .replace(/\]\s*[（(]/g, "](")
    .replace(
      /\]\((?:https?:\/\/)?(?:www\.)?xreels\.fun\/cabinet\?section=([a-z0-9_-]+)[^)]*\)/gi,
      "](cabinet:$1)",
    )
    .replace(/\]\(\s*cabinet:\s*([a-z0-9_-]+)(?:\s+"[^"]*"|\s+'[^']*')?\s*\)/gi, "](cabinet:$1)")
    .replace(/\]\(\s*\/cabinet\?section=([a-z0-9_-]+)[^)]*\)/gi, "](cabinet:$1)");
  // Жирный внутри подписи ссылки чат показывает звёздочками - убираем.
  out = out.replace(/\[\s*\*\*([^\]\n]+?)\*\*\s*\]\(cabinet:/g, "[$1](cabinet:");
  // Другие имена разделов (calendar, niche…) - к каноническому id.
  out = out.replace(/\]\(cabinet:([a-z0-9_-]+)\)/gi, (m, id: string) => {
    const r = resolveChatSectionId(id);
    return r ? `](cabinet:${r})` : m;
  });
  return out;
}

type BareSection = { re: RegExp; id: string };

/** Названия разделов без ссылки: делаем кликабельными, если ссылки в ответе нет совсем. */
const BARE_SECTIONS_RU: BareSection[] = [
  { re: /(?<![\p{L}[])«?(Цех(?:е|а|у|ом)?)»?(?![\p{L}\]])/u, id: "studio" },
  { re: /(?<![\p{L}[])«?(?:Памят(?:ь|и|ью)|Баз(?:а|ы|е|у|ой) знаний о тебе)»?(?![\p{L}\]])/u, id: "unpack" },
  { re: /(?<![\p{L}[])«?(Медиаплан(?:е|а|у|ом)?)»?(?![\p{L}\]])/u, id: "mediaplan" },
  { re: /(?<![\p{L}[])«?(Мо(?:й|ём|его|ему) контент(?:е|а|у)?)»?(?![\p{L}\]])/u, id: "content" },
  { re: /(?<![\p{L}[])«?(Библиотек(?:а|у|е|и|ой))»?(?![\p{L}\]])/u, id: "content" },
  { re: /(?<![\p{L}[])«?(Статистик(?:а|у|е|и|ой))»?(?![\p{L}\]])/u, id: "stats" },
  {
    re: /(?<![\p{L}[])«?(Подключи аккаунт)»?(?![\p{L}\]])/u,
    id: "socials",
  },
  {
    re: /(?<![\p{L}[])«?(Кодовые слова|Кодовых словах|Кодовыми словами)»?(?![\p{L}\]])/u,
    id: "keywords",
  },
];
const BARE_SECTIONS_EN: BareSection[] = [
  { re: /(?<![\p{L}[])(Workshop)(?![\p{L}\]])/u, id: "studio" },
  { re: /(?<![\p{L}[])(Memory|Knowledge base about you)(?![\p{L}\]])/u, id: "unpack" },
  { re: /(?<![\p{L}[])(Media plan)(?![\p{L}\]])/u, id: "mediaplan" },
  { re: /(?<![\p{L}[])(My content)(?![\p{L}\]])/u, id: "content" },
  { re: /(?<![\p{L}[])(Library)(?![\p{L}\]])/u, id: "content" },
  { re: /(?<![\p{L}[])(Stats)(?![\p{L}\]])/u, id: "stats" },
  { re: /(?<![\p{L}[])(Connect account)(?![\p{L}\]])/u, id: "socials" },
  { re: /(?<![\p{L}[])(Code words)(?![\p{L}\]])/u, id: "keywords" },
];

/** Если кликабельной ссылки нет, оборачиваем первое упоминание раздела в [Название](cabinet:id). */
export function linkBareSections(text: string, lang: GreetingLang): string {
  if (hasChatSectionLink(text)) return text;
  for (const { re, id } of lang === "ru" ? BARE_SECTIONS_RU : BARE_SECTIONS_EN) {
    const m = re.exec(text);
    if (!m) continue;
    const label = m[1] ?? m[0];
    const at = m.index + m[0].indexOf(label);
    return `${text.slice(0, at)}[${label}](cabinet:${id})${text.slice(at + label.length)}`;
  }
  return text;
}

/** Готовый текст ответа: нормализуем ссылки, при необходимости делаем раздел кликабельным. */
export function polishGreetingLinks(text: string, lang: GreetingLang): string {
  return linkBareSections(normalizeSectionLinks(text), lang);
}

function timeTemplate(t: string): boolean {
  return t.includes("{hello}");
}

/** Запасной ответ: случайный вариант из пула под шаг, без повтора прошлых ответов и их зачинов. */
export function fallbackGreeting(ctx: GreetingContext, rnd: () => number = Math.random): string {
  const step = greetingStep(ctx.facts);
  const v = vars(ctx);
  const ru = ctx.lang === "ru";
  let templates: string[];
  if (ctx.kind === "ack") {
    const next = fill((ru ? NEXT_HINT_RU : NEXT_HINT_EN)[step], v);
    templates = (ru ? ACK_RU : ACK_EN).map((t) => t.replace("{next}", next));
  } else {
    templates = (ru ? POOL_RU : POOL_EN)[step];
    // Шаг «ближайшая публикация» без даты не используем.
    if (step === "next_post" && !ctx.nextPost) templates = (ru ? POOL_RU : POOL_EN).stats;
  }
  const allowTime = ctx.allowDayPart ?? allowDayPartFor(ctx.previous, rnd);
  const timeOk = templates.filter((t) => timeTemplate(t));
  const plain = templates.filter((t) => !timeTemplate(t));
  let pool = (allowTime && timeOk.length ? timeOk : plain).map((t) => fill(t, v));
  if (!pool.length) pool = templates.map((t) => fill(t, v));
  // Сначала без повторов ответа и зачина, потом без повтора ответа, потом любой.
  const strict = pool.filter(
    (t) => !repeatsPrevious(t, ctx.previous) && !repeatsOpening(t, ctx.previous, ctx.name),
  );
  const loose = pool.filter((t) => !repeatsPrevious(t, ctx.previous));
  const list = strict.length ? strict : loose.length ? loose : pool;
  return polishGreetingLinks(
    sanitizeDashes(list[Math.floor(rnd() * list.length)] ?? list[0]!),
    ctx.lang,
  );
}

const DAYPART_RU: Record<DayPart, string> = {
  morning: "утро",
  day: "день",
  evening: "вечер",
  night: "ночь",
};

const STEP_LINK_RU: Record<GreetingStep, string> = {
  backings: "[Контент-завод](cabinet:studio)",
  build: "[Контент-завод](cabinet:studio)",
  approve: "[Контент-завод](cabinet:studio)",
  socials: "[Подключи аккаунт](cabinet:socials)",
  schedule: "[Медиаплан](cabinet:mediaplan)",
  next_post: "[Медиаплан](cabinet:mediaplan)",
  keywords: "[Кодовые слова](cabinet:keywords)",
  stats: "[Статистика](cabinet:stats)",
};

const STEP_HINT_RU: Record<GreetingStep, string> = {
  backings:
    "подложек ещё нет - предложи начать с подложек: видео, где человек в кадре. Сформулируй шаг по-своему, не повторяй фразу «загрузи видео в Контент-завод» дословно",
  build: "подложки есть, роликов ещё нет - предложи собрать первый ролик",
  approve: "есть собранные ролики, которые ждут «Подтвердить»",
  socials: "ролики есть, соцсеть не подключена - предложи подключить аккаунт",
  schedule: "аккаунт подключён, в графике пусто - предложи поставить ролики в план",
  next_post: "ролики стоят в графике - можно упомянуть ближайшую публикацию",
  keywords: "график есть - можно предложить кодовые слова для комментариев",
  stats: "всё настроено - можно предложить посмотреть охваты или добавить свежие подложки",
};

/** Промпт для модели: короткий живой ответ на «Тут?» / «Привет» по контексту. */
export function greetingPrompt(
  ctx: GreetingContext,
  styleSeed: string,
): { instructions: string; input: string } {
  const f = ctx.facts;
  const step = greetingStep(f);
  const state = f
    ? [
        `база знаний о тебе: ${f.unpack ? "пройдена" : f.unpackStarted ? "начата, но не закончена" : "не начата"}`,
        `подложек (видео человека): ${f.backings}`,
        `собранных роликов: ${f.reels}`,
        `ждут подтверждения: ${f.toApprove}`,
        `подключённых соцсетей: ${f.socials}`,
        `в плане: ${f.planned}`,
        `вышло: ${f.published}`,
        `ботов «Кодовые слова»: ${f.keywordBots}`,
      ].join(", ")
    : "состояние аккаунта неизвестно";
  const dayRule = ctx.allowDayPart
    ? "Время суток можно упомянуть одной короткой деталью, но не обязательно."
    : "Время суток в этом ответе НЕ упоминай (никаких «ночью», «утром», «добрый вечер», «ночная смена»).";
  const openings = ctx.previous
    .slice(-5)
    .map((p) => openingKey(p, ctx.name))
    .filter(Boolean);
  const instructions = [
    "Ты OKI, помощник кабинета xReels - сервиса, который собирает Reels из видео человека. Человек написал короткую реплику вроде «Тут?», «Привет» или «Ау». Ответь живо и по-человечески, как знакомый помощник, а не заготовкой.",
    "Правила: 1-2 коротких предложения, максимум 3. На «ты». Только короткое тире «-». Без канцелярита и без вопросов о том, какая помощь нужна. Не пересказывай инструкцию «спрашивай что угодно про платформу».",
    `Ответь на саму реплику, затем одной фразой предложи следующий конкретный шаг. Название раздела в ответе обязательно оформи кликабельной ссылкой строго в формате [Название](cabinet:id), без жирного внутри, без кавычек и без полной ссылки на сайт. Например: ${STEP_LINK_RU[step]}. Допустимые id: studio (Контент-завод), unpack (База знаний о тебе), library (Мой контент), mediaplan (Медиаплан), stats (Статистика), socials (Подключи аккаунт: экран подключения Instagram и TikTok), keywords (Кодовые слова).`,
    "Учитывай контекст: что человек уже сделал, имя (если есть). Не перечисляй цифры списком. База знаний о тебе - по желанию, никогда не ставь её условием.",
    dayRule,
    "Каждый раз отвечай по-новому: другой зачин (не начинай с тех же слов, что прошлые ответы), другая структура, другие слова для шага. Не повторяй прошлые ответы.",
    "Не называй сторонние сервисы и модели. Раздел про человека и его дело называй «База знаний о тебе».",
    ctx.lang === "en" ? "Answer in English." : "Отвечай по-русски.",
    `Настроение этого ответа: ${styleSeed}.`,
  ].join("\n");
  const input = [
    `Реплика человека: «${ctx.question.trim().slice(0, 120)}»`,
    `Время по Москве: ${ctx.moscowTime} (${DAYPART_RU[ctx.dayPart]}).`,
    `Имя: ${ctx.name ?? "неизвестно"}.`,
    `Состояние аккаунта: ${state}.`,
    `Ближайшая публикация: ${ctx.nextPost ?? "нет"}.`,
    `Следующий шаг: ${STEP_HINT_RU[step]}. Ссылка на раздел для шага: ${STEP_LINK_RU[step]}.`,
    ctx.previous.length
      ? `Прошлые ответы помощника на такие реплики (не повторяй их):\n- ${ctx.previous.slice(-5).join("\n- ")}`
      : "",
    openings.length
      ? `Зачины прошлых ответов (не начинай так): ${openings.map((o) => `«${o}»`).join(", ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { instructions, input };
}

/** Проверка ответа модели: стиль xReels, кликабельная ссылка на существующий раздел, без повторов. */
export function acceptGeneratedGreeting(raw: string, ctx: GreetingContext): string | null {
  let text = sanitizeDashes(
    (raw ?? "").replace(/^["«\s]+|["»\s]+$/g, "").replace(/\s*\n\s*\n\s*/g, "\n"),
  ).trim();
  text = text.replace(/^(OKI|Помощник)\s*:\s*/i, "");
  text = polishGreetingLinks(text, ctx.lang);
  if (text.length < 12 || text.length > 420) return null;
  if (/[—–]/.test(text)) return null;
  if (mentionsProvider(text)) return null;
  if (looksLikeUnpackGate(text)) return null;
  if (PASSIVE_PHRASES.some((r) => r.test(text))) return null;
  if (/спрашивай что угодно про платформу/i.test(text)) return null;
  if (/\b(вы|вам|ваш|ваша|ваше)\b/i.test(text) && ctx.lang === "ru") return null;
  // Ссылка на раздел больше не обязательна: из чата никуда не уводим.
  const links = [...text.matchAll(/\(cabinet:([a-z0-9_-]+)\)/gi)];
  if (links.some((m) => !resolveChatSectionId(m[1] ?? ""))) return null;
  if (/\[[^\]\n]+\]\((?!cabinet:)/.test(text)) return null;
  if (/```/.test(text)) return null;
  if (ctx.allowDayPart === false && mentionsDayPart(text)) return null;
  if (repeatsPrevious(text, ctx.previous)) return null;
  if (repeatsOpening(text, ctx.previous, ctx.name)) return null;
  return text;
}

/** Короткая реплика, на которую нужен живой ответ: приветствие или «спасибо/ок». */
export function casualKind(question: string): "greeting" | "ack" | null {
  if (isGreeting(question)) return "greeting";
  if (isAck(question)) return "ack";
  return null;
}
