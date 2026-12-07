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
import { isChatSectionId } from "./cabinet-chat-links";
import { sanitizeDashes } from "./hook-text";
import { PASSIVE_PHRASES } from "./next-step";
import { isAck, isGreeting, looksLikeUnpackGate, mentionsProvider } from "./cabinet-help";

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
};

export function greetingLang(question: string): GreetingLang {
  return /[а-яё]/i.test(question) || !/[a-z]/i.test(question) ? "ru" : "en";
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
  ru: { morning: "Доброе утро", day: "Добрый день", evening: "Добрый вечер", night: "Доброй ночи" },
  en: { morning: "Good morning", day: "Good afternoon", evening: "Good evening", night: "Hi" },
};

type Vars = { hello: string; name: string; when: string; unpack: string };

type Pool = Record<GreetingStep, string[]>;

const POOL_RU: Pool = {
  backings: [
    "{hello}{name}! Я тут. Давай начнём с [Цеха](cabinet:studio): загрузи пару видео, где ты в кадре, и соберём первый ролик.",
    "На связи{name}! {hello}. Подложек пока нет - загляни в [Цех](cabinet:studio) и загрузи короткое видео с собой в кадре.",
    "Тут-тут{name}! {hello}. Первый шаг - подложки: видео из галереи, где ты в кадре. Их можно загрузить в [Цехе](cabinet:studio).",
    "{hello}{name}, я здесь. {unpack} А ролики начнём в [Цехе](cabinet:studio) - загрузи туда видео, где ты в кадре.",
  ],
  build: [
    "{hello}{name}! Я тут. Подложки уже загружены - осталось собрать первый ролик в [Цехе](cabinet:studio): выбери видео и нажми «Собрать».",
    "На связи{name}! Твои видео в [Цехе](cabinet:studio) ждут сборки. Соберём первый ролик?",
    "Тут{name}! {hello}. Подложки на месте, так что следующий шаг - «Собрать» в [Цехе](cabinet:studio).",
    "{hello}{name}, я здесь. Давай превратим твои подложки в ролик - это в [Цехе](cabinet:studio), кнопка «Собрать».",
  ],
  approve: [
    "{hello}{name}! Я тут. В [Цехе](cabinet:studio) есть готовые ролики, которые ждут твоего «Подтвердить» - заглянешь?",
    "На связи{name}! Ролики собраны и ждут проверки. Открой [Цех](cabinet:studio), посмотри их и подтверди понравившиеся.",
    "Тут{name}! {hello}. Самое время проверить свежие ролики в [Цехе](cabinet:studio) и нажать «Подтвердить».",
    "{hello}{name}, я здесь. Подтверждённые ролики уходят в [Библиотеку](cabinet:library) - проверь их в [Цехе](cabinet:studio).",
  ],
  socials: [
    "{hello}{name}! Я тут. Ролики уже есть, осталось подключить Instagram или TikTok в разделе [Соцсети](cabinet:socials) - и они будут выходить сами.",
    "На связи{name}! Ролики готовы, но аккаунт ещё не подключён. Сделаем это в [Соцсетях](cabinet:socials)?",
    "Тут{name}! {hello}. Чтобы ролики выходили без ручной выкладки, подключи соцсеть в разделе [Соцсети](cabinet:socials).",
    "{hello}{name}, я здесь. Следующий шаг - подключить свой аккаунт в [Соцсетях](cabinet:socials), тогда ролики можно ставить в график.",
  ],
  schedule: [
    "{hello}{name}! Я тут. Ролики есть, аккаунт подключён - поставь их в план в [Медиаплане](cabinet:mediaplan), кнопка «В план».",
    "На связи{name}! В графике пока пусто. Открой [Медиаплан](cabinet:mediaplan) и поставь подтверждённые ролики на удобное время.",
    "Тут{name}! {hello}. Давай расставим ролики по дням в [Медиаплане](cabinet:mediaplan) - регулярные выходы дают больше охватов.",
    "{hello}{name}, я здесь. Следующий шаг - график: в [Медиаплане](cabinet:mediaplan) выбери ролик и нажми «В план».",
  ],
  next_post: [
    "{hello}{name}! Я тут. Ближайшая публикация - {when}, всё видно в [Медиаплане](cabinet:mediaplan).",
    "На связи{name}! По графику следующий ролик выйдет {when}. Загляни в [Медиаплан](cabinet:mediaplan), если хочешь что-то поменять.",
    "Тут{name}! {hello}. Ближайший выход по плану - {when}. Пока ждём, можно добавить свежие подложки в [Цехе](cabinet:studio).",
    "{hello}{name}, я здесь. Следующая публикация стоит на {when} - проверь её в [Медиаплане](cabinet:mediaplan).",
  ],
  keywords: [
    "{hello}{name}! Я тут. Ролики уже в графике - можно настроить [Кодовые слова](cabinet:keywords), чтобы зрители получали ответ в комментариях.",
    "На связи{name}! Хочешь больше заявок с роликов? Настрой [Кодовые слова](cabinet:keywords) - зритель пишет слово, бот отвечает.",
    "Тут{name}! {hello}. Следующий шаг - [Кодовые слова](cabinet:keywords): одно слово в ролике, и зритель получает твой ответ.",
    "{hello}{name}, я здесь. Посмотри [Кодовые слова](cabinet:keywords) - так комментарии под роликами превращаются в диалог.",
  ],
  stats: [
    "{hello}{name}! Я тут. Загляни в [Статистику](cabinet:stats) - там видно, какие ролики зашли лучше, и я подскажу, что снять дальше.",
    "На связи{name}! Всё уже крутится. Посмотри [Статистику](cabinet:stats) и напиши, какие ролики понравились - разберём вместе.",
    "Тут{name}! {hello}. Самое время свериться с [Статистикой](cabinet:stats): какие ролики набрали больше охватов?",
    "{hello}{name}, я здесь. Хочешь свежих кадров? Добавь 2-3 новые подложки в [Цехе](cabinet:studio) - ролики станут разнообразнее.",
  ],
};

const POOL_EN: Pool = {
  backings: [
    "{hello}{name}! I'm here. Let's start in the [Workshop](cabinet:studio): upload a couple of videos where you are on camera.",
    "Right here{name}! {hello}. No clips yet - open the [Workshop](cabinet:studio) and upload a short video of yourself.",
    "Yep, here{name}! First step: clips where you are on camera, uploaded in the [Workshop](cabinet:studio).",
    "{hello}{name}, I'm around. Reels start in the [Workshop](cabinet:studio) - upload a video where you are on camera.",
  ],
  build: [
    "{hello}{name}! I'm here. Your clips are uploaded - build your first reel in the [Workshop](cabinet:studio).",
    "Right here{name}! Your videos are waiting in the [Workshop](cabinet:studio). Shall we build a reel?",
    "Here{name}! {hello}. Next step is Build in the [Workshop](cabinet:studio).",
    "{hello}{name}, I'm around. Let's turn your clips into a reel in the [Workshop](cabinet:studio).",
  ],
  approve: [
    "{hello}{name}! I'm here. Some ready reels in the [Workshop](cabinet:studio) are waiting for your Confirm.",
    "Right here{name}! Your reels are built and waiting for review in the [Workshop](cabinet:studio).",
    "Here{name}! {hello}. Time to check the fresh reels in the [Workshop](cabinet:studio).",
    "{hello}{name}, I'm around. Confirmed reels go to the [Library](cabinet:library) - review them in the [Workshop](cabinet:studio).",
  ],
  socials: [
    "{hello}{name}! I'm here. You have reels - connect Instagram or TikTok in [Socials](cabinet:socials) so they post on their own.",
    "Right here{name}! Reels are ready, but no account is connected yet. Let's do it in [Socials](cabinet:socials).",
    "Here{name}! {hello}. Connect a social account in [Socials](cabinet:socials) to skip manual posting.",
    "{hello}{name}, I'm around. Next step: connect your account in [Socials](cabinet:socials).",
  ],
  schedule: [
    "{hello}{name}! I'm here. Put your reels into the plan in [Media plan](cabinet:mediaplan).",
    "Right here{name}! The schedule is empty. Open [Media plan](cabinet:mediaplan) and plan your confirmed reels.",
    "Here{name}! {hello}. Let's spread reels across days in [Media plan](cabinet:mediaplan).",
    "{hello}{name}, I'm around. Next step: the schedule in [Media plan](cabinet:mediaplan).",
  ],
  next_post: [
    "{hello}{name}! I'm here. Next publication: {when}, see it in [Media plan](cabinet:mediaplan).",
    "Right here{name}! The next reel goes out {when}. Check [Media plan](cabinet:mediaplan) to change anything.",
    "Here{name}! {hello}. Next planned post: {when}.",
    "{hello}{name}, I'm around. The next publication is set for {when} - see [Media plan](cabinet:mediaplan).",
  ],
  keywords: [
    "{hello}{name}! I'm here. Set up [Code words](cabinet:keywords) so viewers get a reply in comments.",
    "Right here{name}! Want more leads from reels? Try [Code words](cabinet:keywords).",
    "Here{name}! {hello}. Next step: [Code words](cabinet:keywords).",
    "{hello}{name}, I'm around. Take a look at [Code words](cabinet:keywords).",
  ],
  stats: [
    "{hello}{name}! I'm here. Check [Stats](cabinet:stats) to see which reels did best.",
    "Right here{name}! Everything is running. Look at [Stats](cabinet:stats).",
    "Here{name}! {hello}. Time to check [Stats](cabinet:stats).",
    "{hello}{name}, I'm around. Add 2-3 fresh clips in the [Workshop](cabinet:studio) for more variety.",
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
  backings: "Дальше - подложки в [Цехе](cabinet:studio).",
  build: "Дальше - собрать ролик в [Цехе](cabinet:studio).",
  approve: "Дальше - проверить готовые ролики в [Цехе](cabinet:studio).",
  socials: "Дальше - подключить аккаунт в [Соцсетях](cabinet:socials).",
  schedule: "Дальше - поставить ролики в план в [Медиаплане](cabinet:mediaplan).",
  next_post: "Ближайшая публикация - {when}, она в [Медиаплане](cabinet:mediaplan).",
  keywords: "Дальше можно настроить [Кодовые слова](cabinet:keywords).",
  stats: "Загляни в [Статистику](cabinet:stats) - посмотрим, что зашло лучше.",
};
const NEXT_HINT_EN: Record<GreetingStep, string> = {
  backings: "Next: clips in the [Workshop](cabinet:studio).",
  build: "Next: build a reel in the [Workshop](cabinet:studio).",
  approve: "Next: review ready reels in the [Workshop](cabinet:studio).",
  socials: "Next: connect your account in [Socials](cabinet:socials).",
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
        ? "Распаковку можно продолжить в любой момент."
        : ""
      : ru
        ? "Если захочешь хуки точнее, пройди [Распаковку](cabinet:unpack) - это по желанию."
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

/** Запасной ответ: случайный вариант из пула под шаг, не повторяющий прошлые ответы. */
export function fallbackGreeting(ctx: GreetingContext, rnd: () => number = Math.random): string {
  const step = greetingStep(ctx.facts);
  const v = vars(ctx);
  const ru = ctx.lang === "ru";
  let pool: string[];
  if (ctx.kind === "ack") {
    const next = fill((ru ? NEXT_HINT_RU : NEXT_HINT_EN)[step], v);
    pool = (ru ? ACK_RU : ACK_EN).map((t) => fill(t.replace("{next}", next), v));
  } else {
    pool = (ru ? POOL_RU : POOL_EN)[step].map((t) => fill(t, v));
    // Шаг «ближайшая публикация» без даты не используем.
    if (step === "next_post" && !ctx.nextPost)
      pool = (ru ? POOL_RU : POOL_EN).stats.map((t) => fill(t, v));
  }
  const fresh = pool.filter((t) => !repeatsPrevious(t, ctx.previous));
  const list = fresh.length ? fresh : pool;
  return sanitizeDashes(list[Math.floor(rnd() * list.length)] ?? list[0]!);
}

const DAYPART_RU: Record<DayPart, string> = {
  morning: "утро",
  day: "день",
  evening: "вечер",
  night: "ночь",
};

const STEP_HINT_RU: Record<GreetingStep, string> = {
  backings:
    "подложек ещё нет - предложи загрузить видео, где человек в кадре, в [Цех](cabinet:studio)",
  build: "подложки есть, роликов ещё нет - предложи собрать первый ролик в [Цехе](cabinet:studio)",
  approve: "есть собранные ролики, которые ждут «Подтвердить» в [Цехе](cabinet:studio)",
  socials:
    "ролики есть, соцсеть не подключена - предложи подключить аккаунт в [Соцсетях](cabinet:socials)",
  schedule:
    "аккаунт подключён, в графике пусто - предложи поставить ролики в план в [Медиаплане](cabinet:mediaplan)",
  next_post:
    "ролики стоят в графике - можно упомянуть ближайшую публикацию и [Медиаплан](cabinet:mediaplan)",
  keywords: "график есть - можно предложить [Кодовые слова](cabinet:keywords)",
  stats:
    "всё настроено - можно предложить [Статистику](cabinet:stats) или свежие подложки в [Цехе](cabinet:studio)",
};

/** Промпт для модели: короткий живой ответ на «Тут?» / «Привет» по контексту. */
export function greetingPrompt(
  ctx: GreetingContext,
  styleSeed: string,
): { instructions: string; input: string } {
  const f = ctx.facts;
  const state = f
    ? [
        `распаковка: ${f.unpack ? "пройдена" : f.unpackStarted ? "начата, но не закончена" : "не начата"}`,
        `подложек (видео человека): ${f.backings}`,
        `собранных роликов: ${f.reels}`,
        `ждут подтверждения: ${f.toApprove}`,
        `подключённых соцсетей: ${f.socials}`,
        `в плане: ${f.planned}`,
        `вышло: ${f.published}`,
        `ботов «Кодовые слова»: ${f.keywordBots}`,
      ].join(", ")
    : "состояние аккаунта неизвестно";
  const instructions = [
    "Ты OKI, помощник кабинета xReels - сервиса, который собирает Reels из видео человека. Человек написал короткую реплику вроде «Тут?», «Привет» или «Ау». Ответь живо и по-человечески, как знакомый помощник, а не заготовкой.",
    "Правила: 1-2 коротких предложения, максимум 3. На «ты». Только короткое тире «-». Без канцелярита и без вопросов о том, какая помощь нужна. Не пересказывай инструкцию «спрашивай что угодно про платформу».",
    "Ответь на саму реплику (на «Тут?» - подтверди, что ты тут), затем одной фразой предложи следующий конкретный шаг и вставь ссылку на раздел в формате [Название](cabinet:id). Допустимые id: studio (Цех), unpack (Распаковка), library (Библиотека), mediaplan (Медиаплан), stats (Статистика), socials (Социальные сети), keywords (Кодовые слова).",
    "Учитывай контекст: время суток по Москве, имя (если есть), что человек уже сделал. Не перечисляй цифры списком, упомяни максимум один факт, если он к месту. Распаковка - по желанию, никогда не ставь её условием.",
    "Каждый раз формулируй по-новому: другие слова, другое начало, другой порядок. Не повторяй прошлые ответы.",
    "Не называй сторонние сервисы и модели. Раздел про человека и его дело называй «Распаковка».",
    ctx.lang === "en" ? "Answer in English." : "Отвечай по-русски.",
    `Вариант настроения ответа: ${styleSeed}.`,
  ].join("\n");
  const input = [
    `Реплика человека: «${ctx.question.trim().slice(0, 120)}»`,
    `Время по Москве: ${ctx.moscowTime} (${DAYPART_RU[ctx.dayPart]}).`,
    `Имя: ${ctx.name ?? "неизвестно"}.`,
    `Состояние аккаунта: ${state}.`,
    `Ближайшая публикация: ${ctx.nextPost ?? "нет"}.`,
    `Следующий шаг: ${STEP_HINT_RU[greetingStep(f)]}.`,
    ctx.previous.length
      ? `Прошлые ответы помощника на такие реплики (не повторяй их):\n- ${ctx.previous.slice(-5).join("\n- ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
  return { instructions, input };
}

/** Проверка ответа модели: стиль xReels, ссылка на существующий раздел, без повторов. */
export function acceptGeneratedGreeting(raw: string, ctx: GreetingContext): string | null {
  let text = sanitizeDashes(
    (raw ?? "").replace(/^["«\s]+|["»\s]+$/g, "").replace(/\s*\n\s*\n\s*/g, "\n"),
  ).trim();
  text = text.replace(/^(OKI|Помощник)\s*:\s*/i, "");
  if (text.length < 12 || text.length > 420) return null;
  if (/[—–]/.test(text)) return null;
  if (mentionsProvider(text)) return null;
  if (looksLikeUnpackGate(text)) return null;
  if (PASSIVE_PHRASES.some((r) => r.test(text))) return null;
  if (/спрашивай что угодно про платформу/i.test(text)) return null;
  if (/\b(вы|вам|ваш|ваша|ваше)\b/i.test(text) && ctx.lang === "ru") return null;
  const links = [...text.matchAll(/\(cabinet:([a-z]+)\)/g)];
  if (!links.length) return null;
  if (links.some((m) => !isChatSectionId(m[1]))) return null;
  if (/\[[^\]]+\]\((?!cabinet:)/.test(text)) return null;
  if (repeatsPrevious(text, ctx.previous)) return null;
  return text;
}

/** Короткая реплика, на которую нужен живой ответ: приветствие или «спасибо/ок». */
export function casualKind(question: string): "greeting" | "ack" | null {
  if (isGreeting(question)) return "greeting";
  if (isAck(question)) return "ack";
  return null;
}
