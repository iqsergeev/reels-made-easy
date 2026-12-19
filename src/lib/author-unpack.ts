/**
 * «Распаковка» с OKI (1.235): три части, каждая отдельно.
 * 1) Интервью - по одному вопросу, простыми словами; на общий ответ OKI переспрашивает и просит
 *    конкретный случай (кто, где, что сказал, чем закончилось). Считаем покрытие тем, а не число вопросов.
 * 2) Профиль автора - собирается ТОЛЬКО из ответов: у каждого пункта номера ответов-источников,
 *    пункт без источника выбрасываем, цифры без источника и спорное помечаем «[уточнить]».
 * 3) Генератор - 5 сценариев «говорящая голова» (хуки, заголовок, описание, раскадровка по секундам)
 *    по пяти законам удержания; проверку законов делает код, а не модель.
 *
 * Здесь только чистые функции и тексты. Сервер - author-unpack.server.ts / author-unpack.functions.ts,
 * экран - components/cabinet/AuthorUnpack.tsx. В промпты генерации профиль попадает через
 * loadUnpackProfile (unpack.server.ts) -> authorToUnpackProfile.
 */
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { sanitizeDashes } from "./hook-text";
import type { UnpackProfile } from "./unpack";
import { normalizeScenarioParagraphs, scenarioParagraphProblems } from "./scenario-samples";

export const OKI_NAME = "OKI";
/** Аватар OKI (арт владельца, голова с постера). */
export const OKI_AVATAR = "/oki-avatar.webp";
export const OKI_SCENE = "/oki-scene.webp";
export const UNCLEAR = "[уточнить]";

export type TopicId =
  | "who"
  | "offer"
  | "client"
  | "pain"
  | "now_after"
  | "story"
  | "voice"
  | "tried"
  | "fears"
  | "faq"
  | "results"
  | "myths"
  | "story_client"
  | "story_fail"
  | "taboo"
  | "why_you"
  | "price"
  | "first_client"
  | "day"
  | "dream"
  | "words"
  | "goal";

export type BlogGoal = "commercial" | "personal" | "unknown";

export type Topic = {
  id: TopicId;
  q: string;
  qEn: string;
  story?: boolean;
  /** Вопрос про продажи: при некоммерческой цели блога его пропускаем. */
  sales?: boolean;
  qPersonal?: string;
  qPersonalEn?: string;
};

/** Первые три вопроса «Быстро» и «Подробно» - одна формулировка на оба режима. */
export const GOAL_QUESTION: Topic = {
  id: "goal",
  q: "Зачем тебе рилс и другой контент? Что зритель должен сделать после просмотра, какое целевое действие?",
  qEn: "Why do you need reels and other content? What should the viewer do after watching, what is the target action?",
};

export const PAIN_QUESTION: Topic = {
  id: "pain",
  q: "Какую проблему зрителя или клиента ты решаешь?",
  qEn: "What problem of the viewer or client do you solve?",
};

export const OFFER_QUESTION: Topic = {
  id: "offer",
  q: "Что ты продаешь и кому? Опиши портрет целевой аудитории покупателя или зрителя (если не продаешь): пол, возраст, интересы и другие критерии",
  qEn: "What do you sell and to whom? Describe the buyer or viewer portrait (if you do not sell): gender, age, interests and other criteria",
};

/** Старые формулировки: по ним узнаём незакрытый вопрос после смены порядка. */
export const LEGACY_UNPACK_QUESTIONS = [
  "Для чего ты ведёшь блог? Продажи, личный бренд или для себя - самовыражение, близкие, просто в удовольствие. Напиши своими словами.",
  "Why do you run your blog? Sales, a personal brand, or for yourself - self-expression, people close to you, just for fun. Write it in your own words.",
  "Что ты продаёшь или хочешь продавать через ролики? Услуга, товар, консультация, курс - и сколько это примерно стоит?",
  "Что ты продаёшь или чем полезен людям? Услуга, товар, курс, консультация - одной-двумя фразами.",
  "С какой проблемой к тебе приходят? Напиши так, как говорит сам клиент - его словами, можно прямо фразу из переписки.",
  "С какой проблемой к тебе обычно приходят? Напиши так, как это говорит сам клиент.",
  "Кто твой клиент? Сколько ему примерно лет, чем он живёт и в какой момент жизни обычно к тебе приходит?",
  "Для кого твои ролики? Кто твой клиент или зритель?",
] as const;

/** Подробная распаковка: цель роликов, проблема, что продаёшь и кому, затем остальные темы. */
export const QUICK_TOPICS: Topic[] = [
  GOAL_QUESTION,
  PAIN_QUESTION,
  OFFER_QUESTION,
  {
    id: "who",
    q: "Расскажи о себе, как новому знакомому: чем ты занимаешься, сколько лет уже в этом и как вообще в это пришёл?",
    qEn: "Tell me about yourself like you would a new friend: what do you do, for how many years, and how did you get into it?",
    qPersonal:
      "Расскажи о себе, как новому знакомому: чем ты занимаешься, о чём твой блог и как ты вообще начал выкладывать ролики?",
    qPersonalEn:
      "Tell me about yourself like you would a new friend: what do you do, what is your blog about, and how did you start posting videos?",
  },
  {
    id: "client",
    q: "В какой момент зритель или клиент обычно открывает твой ролик или пишет тебе?",
    qEn: "When does a viewer or client usually open your video or write to you?",
    qPersonal: "В какой момент зритель обычно открывает твоё видео?",
    qPersonalEn: "When does a viewer usually open your video?",
  },
  {
    id: "now_after",
    q: "Как выглядит обычный день клиента сейчас, с этой проблемой? И как он будет выглядеть, когда проблема решится? Нужна простая бытовая картинка: что он видит, делает, говорит.",
    qEn: "What does your client's normal day look like now, with this problem? And once it's solved? Give me an everyday picture: what they see, do, say.",
    qPersonal:
      "Как выглядит обычный день человека, который тебя смотрит? И что меняется после твоего ролика? Нужна простая бытовая картинка: что он видит, делает, говорит.",
    qPersonalEn:
      "What does a normal day look like for someone who watches you? And what changes after your video? Give me an everyday picture: what they see, do, say.",
  },
  {
    id: "story",
    q: "Вспомни одну историю - свою или клиента, где сначала не получалось. Что пробовали, где ошиблись, какой был самый острый момент и чем всё закончилось?",
    qEn: "Recall one story - yours or a client's - where things didn't work at first. What was tried, where did it go wrong, what was the sharpest moment and how did it end?",
    qPersonal:
      "Вспомни одну историю из жизни или блога, где сначала не получалось. Что пробовал, где ошибся, какой был самый острый момент и чем всё закончилось?",
    qPersonalEn:
      "Recall one story from life or the blog where things didn't work at first. What did you try, where did it go wrong, what was the sharpest moment and how did it end?",
    story: true,
  },
  {
    id: "voice",
    q: "Как ты говоришь в жизни - строго, с юмором, дерзко, по-дружески? И о чём ты точно не хочешь говорить в камеру?",
    qEn: "How do you talk in real life - strict, funny, bold, friendly? And what will you never talk about on camera?",
  },
];

/**
 * Экспресс-распаковка (1.273): 6 коротких вопросов, около 5 минут, без уточнений.
 * Темы who/client/offer/pain/voice те же, что в быстрой, поэтому при переходе на полную распаковку
 * уже данные ответы не теряются и не переспрашиваются. Режим помечается значением EXPRESS_MARK в batch
 * (в этапе quick batch больше ничего не хранит), поэтому миграция не нужна.
 */
export const EXPRESS_MARK = "express";
/** На бесплатном тарифе экспресс - максимум 5 вопросов (проверка на сервере); у подписчика и владельца - все 6. */
export const EXPRESS_FREE_LIMIT = 5;
export const FULL_UNPACK_NEEDS_PLAN_RU = "Полная база знаний о тебе доступна с подпиской.";
export const FULL_UNPACK_NEEDS_PLAN_EN = "Full knowledge base about you is available with a subscription.";
export const EXPRESS_TOPICS: Topic[] = [
  GOAL_QUESTION,
  PAIN_QUESTION,
  OFFER_QUESTION,
  {
    id: "who",
    q: "Расскажи коротко: кто ты и чем занимаешься?",
    qEn: "Tell me briefly: who are you and what do you do?",
    qPersonal: "Расскажи коротко: кто ты, чем занимаешься и о чём твой блог?",
    qPersonalEn: "Tell me briefly: who are you, what do you do, and what is your blog about?",
  },
  {
    id: "client",
    q: "В какой момент человек обычно открывает твой ролик?",
    qEn: "When does a person usually open your video?",
    qPersonal: "В какой момент зритель обычно открывает твоё видео?",
    qPersonalEn: "When does a viewer usually open your video?",
  },
  {
    id: "voice",
    q: "Какой стиль и тон тебе ближе в роликах - по-дружески, строго, с юмором, дерзко?",
    qEn: "Which style and tone fit your videos best - friendly, strict, funny, bold?",
  },
];

/** Приписка к сценарным роликам без профиля ниши: «просто так» и экспресс-черновик. */
export const DEEP_SCENARIOS_ONLY_FULL_RU =
  "Глубокие сценарии роликов открываются после полной базы знаний о тебе.";
export const DEEP_SCENARIOS_ONLY_FULL_EN = "Deep video scripts open after the full knowledge base about you.";

export function scenarioNoNicheNote(lang: "ru" | "en"): string {
  return lang === "en"
    ? "These stories were put together just so, not tied to your niche. To get reels for your niche - go through the knowledge base about you."
    : "Сценарии собраны просто так, без привязки к нише. Чтобы ролики были под твою нишу - пройди «Базу знаний о тебе».";
}

/** Экспресс-режим включён в этапе quick, если в batch стоит метка. */
export function isExpressMode(stage: string | null | undefined, batch: unknown): boolean {
  return stage !== "deep" && Array.isArray(batch) && batch.includes(EXPRESS_MARK);
}

/** Текст вопроса темы: в экспрессе - короткая формулировка, иначе обычная. Для некоммерческой цели - формулировка без продаж. */
export function topicQuestion(
  topic: Topic,
  lang: "ru" | "en",
  express: boolean,
  goal: BlogGoal = "unknown",
): string {
  const t = express ? (EXPRESS_TOPICS.find((x) => x.id === topic.id) ?? topic) : topic;
  if (goal === "personal") {
    if (lang === "en" && t.qPersonalEn) return t.qPersonalEn;
    if (lang !== "en" && t.qPersonal) return t.qPersonal;
  }
  return lang === "en" ? t.qEn : t.q;
}

/** Первый вопрос экспресса - его можно показать сразу, без ожидания сервера. */
export function firstExpressQuestion(lang: "ru" | "en" = "ru"): string {
  const t = EXPRESS_TOPICS[0]!;
  return lang === "en" ? t.qEn : t.q;
}

/** Глубокая распаковка: темы порциями по DEEP_BATCH. Вместе с уточнениями - до ~40 вопросов. */
export const DEEP_TOPICS: Topic[] = [
  {
    id: "tried",
    q: "Что клиент обычно уже пробовал до тебя, чтобы решить проблему? И почему это не сработало?",
    qEn: "What has your client usually tried before you? And why didn't it work?",
    qPersonal: "Что зритель обычно уже пробовал сам, пока не нашёл твои ролики? И почему этого не хватило?",
    qPersonalEn: "What has a viewer usually tried on their own before finding your videos? And why wasn't that enough?",
  },
  {
    id: "fears",
    q: "Чего клиент боится или в чём сомневается, прежде чем купить? Что он говорит, когда тянет с решением?",
    qEn: "What is your client afraid of or unsure about before buying? What do they say when they stall?",
    sales: true,
  },
  {
    id: "faq",
    q: "Какие вопросы тебе задают чаще всего? Напиши 2-3, как их обычно пишут.",
    qEn: "Which questions do you get asked most often? Write 2-3 the way people usually ask them.",
    qPersonal: "Какие вопросы тебе пишут зрители чаще всего? Напиши 2-3, как их обычно пишут.",
    qPersonalEn: "Which questions do viewers send you most often? Write 2-3 the way people usually ask them.",
  },
  {
    id: "results",
    q: "Какие у тебя самые сильные результаты? Цифры, сроки, «было - стало» у клиентов или у тебя.",
    qEn: "What are your strongest results? Numbers, timeframes, before and after - for clients or for you.",
    qPersonal: "Какие у тебя самые сильные результаты в блоге или в жизни? Цифры, сроки, «было - стало», если они есть.",
    qPersonalEn: "What are your strongest results in the blog or in life? Numbers, timeframes, before and after, if you have them.",
  },
  {
    id: "myths",
    q: "С чем в твоей сфере ты не согласен? Какие советы или мифы тебя бесят?",
    qEn: "What in your field do you disagree with? Which advice or myths annoy you?",
  },
  {
    id: "story_client",
    q: "Расскажи историю клиента, которой ты гордишься. С чем он пришёл, какой был самый острый момент и чем всё закончилось?",
    qEn: "Tell me a client story you're proud of. What did they come with, what was the sharpest moment and how did it end?",
    qPersonal:
      "Расскажи историю из блога или жизни, которой ты гордишься. С чего всё началось, какой был самый острый момент и чем закончилось?",
    qPersonalEn:
      "Tell me a story from the blog or from life that you're proud of. How did it start, what was the sharpest moment and how did it end?",
    story: true,
  },
  {
    id: "story_fail",
    q: "А теперь про провал: что ты пробовал и где ошибся? Сколько раз начинал заново и что было в самый тяжёлый момент?",
    qEn: "Now a failure: what did you try and where did you go wrong? How many times did you start over and what happened at the hardest moment?",
    story: true,
  },
  {
    id: "why_you",
    q: "Почему клиенты в итоге выбирают тебя, а не другого? Что они сами об этом говорят?",
    qEn: "Why do clients end up choosing you and not someone else? What do they say about it?",
    qPersonal: "Почему люди остаются смотреть именно тебя, а не другой блог? Что они сами об этом пишут?",
    qPersonalEn: "Why do people keep watching you and not another blog? What do they write about it?",
  },
  {
    id: "price",
    q: "Что тебе говорят про цену? Вспомни конкретный разговор: кто, что сказал и чем закончилось.",
    qEn: "What do people say about your price? Recall a specific conversation: who said what and how it ended.",
    sales: true,
  },
  {
    id: "first_client",
    q: "Как ты нашёл своего первого клиента или сделал первую продажу?",
    qEn: "How did you get your first client or make your first sale?",
    sales: true,
    story: true,
  },
  {
    id: "day",
    q: "Как выглядит твой обычный рабочий день? Что в нём есть такого, чего не видят со стороны?",
    qEn: "What does your normal working day look like? What's in it that people don't see from outside?",
    qPersonal: "Как выглядит твой обычный день, когда ты снимаешь или выкладываешь ролики? Что в нём есть такого, чего не видят со стороны?",
    qPersonalEn: "What does your normal day look like when you film or post videos? What's in it that people don't see from outside?",
  },
  {
    id: "dream",
    q: "Какой клиент для тебя идеальный? Опиши одного реального человека, с кем было легко и здорово.",
    qEn: "Who is your ideal client? Describe one real person it was easy and great to work with.",
    qPersonal: "Какой зритель для тебя идеальный? Опиши одного реального человека, которому твои ролики особенно заходят.",
    qPersonalEn: "Who is your ideal viewer? Describe one real person your videos especially land with.",
  },
  {
    id: "words",
    q: "Какие слова и фразы ты часто говоришь? А какие слова в роликах тебе точно не нравятся?",
    qEn: "Which words and phrases do you often say? And which words in videos do you dislike?",
  },
  {
    id: "taboo",
    q: "Есть ли ещё темы, клиенты или подробности, которые нельзя показывать в роликах?",
    qEn: "Are there any other topics, clients or details that must never appear in videos?",
    qPersonal: "Есть ли ещё темы или подробности, которые нельзя показывать в роликах?",
    qPersonalEn: "Are there any other topics or details that must never appear in videos?",
  },
];

export const DEEP_BATCH = 5;
export const ALL_TOPICS: Topic[] = [
  ...QUICK_TOPICS,
  ...DEEP_TOPICS,
  ...EXPRESS_TOPICS.filter((t) => !QUICK_TOPICS.some((q) => q.id === t.id)),
];

export function topicById(id: string): Topic | undefined {
  return ALL_TOPICS.find((t) => t.id === id);
}

/** Первый вопрос быстрой распаковки - его можно показать сразу, без ожидания сервера. */
export function firstQuickQuestion(lang: "ru" | "en" = "ru"): string {
  const t = QUICK_TOPICS[0]!;
  return lang === "en" ? t.qEn : t.q;
}

/** Сколько уточнений на тему: в историях острый момент и финал часто приходится вытягивать. */
export function maxFollowups(topic: Topic): number {
  return topic.story ? 2 : 1;
}

export type TopicState = { status: "asked" | "done" | "skipped"; followups: number };
export type Topics = Partial<Record<TopicId, TopicState>>;
export type CurrentQuestion = {
  topic: TopicId;
  text: string;
  followup: boolean;
  ack?: string;
  /** Реплика человека, которая не ответ на вопрос (вопрос к OKI, «что делаем?»). В чате, но не в ответах. */
  aside?: string;
};

/** Интервью открыто, ответа ещё нет, а текущего вопроса нет - нужно посеять первый вопрос. */
export function shouldSeedInterviewQuestion(
  status: string,
  current: CurrentQuestion | null,
  answersCount: number,
): boolean {
  return status === "interview" && !current && answersCount === 0;
}

export const ANSWER_MAX = OKI_INPUT_MAX;
/** Ответ такой длины с деталями обычно уже конкретный - судью можно не звать. */
export const LONG_ANSWER = 420;

export function cleanText(raw: unknown, max = 600): string {
  if (typeof raw !== "string") return "";
  return sanitizeDashes(raw).replace(/\s+/g, " ").trim().slice(0, max);
}

export function cleanAnswer(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return sanitizeDashes(raw)
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, ANSWER_MAX);
}

/** Признаки общего ответа без конкретики: короткий и без деталей. Запасной судья, если модель не ответила. */
export function looksVague(answer: string): boolean {
  const a = answer.trim();
  if (a.length < 25) return true;
  const words = a.split(/\s+/).length;
  const hasDetail =
    /\d|«|"|сказал|сказала|говорит|написал|написала|пришл|пришёл|когда|однажды|потом/i.test(a);
  return words < 12 && !hasDetail;
}

export function refusesSale(answer: string): boolean {
  const a = answer.toLowerCase().replace(/ё/g, "е");
  return /не\s+хочу.{0,24}прода|ничего не прода|не\s+прода|без продаж|ничего не предлага|продавать не|нечего прода|don't sell|do not sell|not selling/.test(
    a,
  );
}

/** Цель по ответу на первый вопрос и по старым ответам «для чего блог». Поздние вопросы про цену пропускаем только при personal. */
export function classifyBlogGoal(answer: string): BlogGoal {
  const a = answer.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
  if (!a) return "unknown";
  if (/^продажи$|^sales$|^для продаж/.test(a)) return "commercial";
  if (/^личный бренд$|^personal brand$|^для себя$|^for myself$/.test(a)) return "personal";
  const noSale = refusesSale(a);
  const sells =
    /продаж|продаю|продавать|заявк|клиент|услуг|\bкурс|бизнес|заработ|монетиз|\bлид|консультац|товар|заказ|выручк|оффер|куп(ит|ил|ить)|покупк|оплат|запис(аться|ь)|остав(ил|ить) заявк/.test(
      a,
    );
  if (sells && !noSale) return "commercial";
  if (
    noSale ||
    /для себя|самовыра|хобби|удовольств|для души|родствен|близк|просто так|творчеств|личн\w*\s+бренд|узнаваем|подписчик|подпис(ался|аться|ка)|лайк|досмотр|personal brand|for myself|self-express|follow|subscribe/.test(
      a,
    )
  )
    return "personal";
  return "unknown";
}

export function goalFromAnswers(
  answers: readonly { topic: string; answer: string }[],
): BlogGoal {
  let goal: BlogGoal = "unknown";
  for (const row of answers) {
    if (row.topic === "goal") goal = classifyBlogGoal(row.answer);
  }
  for (let i = answers.length - 1; i >= 0; i--) {
    const row = answers[i]!;
    if (row.topic !== "offer") continue;
    if (refusesSale(row.answer)) return "personal";
    const fromOffer = classifyBlogGoal(row.answer);
    if (fromOffer === "commercial") return "commercial";
    break;
  }
  return goal;
}

export function isSalesTopic(id: TopicId): boolean {
  return id === "fears" || id === "price" || id === "first_client";
}

/** Язык уже показанного вопроса: кириллица - русский, иначе английский. */
export function unpackQuestionLang(text: string): "ru" | "en" {
  return /[а-яё]/i.test(text) ? "ru" : "en";
}

/**
 * Незакрытый основной вопрос показываем текущей формулировкой темы.
 * Ответ хранится по id темы, поэтому старый текст не переезжает на новый вопрос.
 */
export function presentCurrentQuestion(
  current: CurrentQuestion,
  lang: "ru" | "en",
  express: boolean,
  goal: BlogGoal = "unknown",
): CurrentQuestion {
  if (current.followup) return current;
  const topic = topicById(current.topic);
  if (!topic) return current;
  const text = topicQuestion(topic, lang, express, goal);
  return text && text !== current.text ? { ...current, text } : current;
}

/** Запасной «кто ты»: берём ответ темы who, а не первый ответ нового порядка. */
export function fallbackAboutAnswer(
  answers: readonly { topic: string; answer: string }[],
): { index: number; text: string } | null {
  const who = answers.findIndex((a) => a.topic === "who" && a.answer.trim());
  const idx = who >= 0 ? who : answers.findIndex((a) => a.answer.trim());
  if (idx < 0) return null;
  return { index: idx, text: answers[idx]!.answer.trim() };
}

function topicsForGoal(pool: readonly Topic[], goal: BlogGoal): Topic[] {
  if (goal !== "personal") return [...pool];
  return pool.filter((t) => !t.sales && !isSalesTopic(t.id));
}

/** Уточнение по текущей теме, а не общий вопрос «кто это был». */
export function genericFollowup(
  topic: Topic,
  lang: "ru" | "en" = "ru",
  goal: BlogGoal = "unknown",
): string {
  const personal = goal === "personal";
  if (lang === "en") {
    if (topic.story)
      return "Tell me more: what exactly happened at the sharpest moment, who said what, and how did it end?";
    switch (topic.id) {
      case "goal":
        return "Please clarify: what should the viewer do after watching, what is the target action?";
      case "who":
        return "Tell me a bit more: what do you do, and what do you usually want to talk about in videos?";
      case "offer":
        return "If you sell something, what is it and who is it for? If you don't sell, describe the viewer: gender, age, interests.";
      case "client":
        return personal
          ? "When does a viewer usually open your video?"
          : "When does a viewer or client usually open your video or write to you?";
      case "pain":
        return "What problem of the viewer or client do you solve? Write it in their words.";
      case "voice":
        return "How do you usually talk: friendly, strict, funny or bold?";
      default:
        return "Can you say a bit more, in your own words, about this question?";
    }
  }
  if (topic.story)
    return "Расскажи подробнее: что именно случилось в самый острый момент, кто что сказал и чем всё закончилось?";
  switch (topic.id) {
    case "goal":
      return "Уточни, пожалуйста: что зритель должен сделать после просмотра, какое целевое действие?";
    case "who":
      return "Расскажи чуть подробнее: чем ты занимаешься и о чём обычно хочешь говорить в роликах?";
    case "offer":
      return "Если продаешь - что именно и кому? Если не продаешь - опиши зрителя: пол, возраст, интересы.";
    case "client":
      return personal
        ? "В какой момент зритель обычно открывает твоё видео?"
        : "В какой момент зритель или клиент обычно открывает твой ролик или пишет тебе?";
    case "pain":
      return "Какую проблему зрителя или клиента ты решаешь? Напиши их словами.";
    case "voice":
      return "Как ты обычно говоришь: по-дружески, строго, с юмором или дерзко?";
    default:
      return "Можешь чуть подробнее, своими словами, именно про этот вопрос?";
  }
}

/** Ответ уже закрывает тему: отказ от продаж, ясная цель, короткое «кто ты». */
export function answerLooksComplete(topic: Topic, answer: string): boolean {
  const a = answer.trim();
  if (!a) return false;
  if (topic.id === "offer" && refusesSale(a)) return true;
  if (topic.id === "goal")
    return classifyBlogGoal(a) !== "unknown" || a.split(/\s+/).length >= 3;
  if ((topic.id === "who" || topic.id === "voice") && (a.length >= 8 || a.split(/\s+/).length >= 2))
    return true;
  return !looksVague(a);
}

/** Уточнение должно быть про текущий вопрос, а не шаблон «кто это был». */
export function followupFitsTopic(topic: Topic, followup: string): boolean {
  const f = followup.toLowerCase().replace(/ё/g, "е");
  if (!f.trim()) return false;
  const clientish =
    /кто это был|кто это|конкретный случай|что сказал|чем закончилось|живой пример|who it was|who was it|what they said/.test(
      f,
    );
  if (clientish && !topic.story && topic.id !== "client" && topic.id !== "pain" && topic.id !== "story_client")
    return false;
  if (
    (topic.id === "who" || topic.id === "goal" || topic.id === "voice") &&
    /что ты прода|сколько стоит|what do you sell|your price/.test(f)
  )
    return false;
  return true;
}

/**
 * Нужно ли переспросить и каким текстом.
 * Ясный ответ и отказ «ничего не продаю» дальше не уточняем.
 * Чужое уточнение модели (про другого человека или другую тему) отбрасываем.
 */
export function pickFollowup(args: {
  topic: Topic;
  answer: string;
  lang: "ru" | "en";
  allowFollowup: boolean;
  turn: { enough: boolean; followup: string } | null;
  goal?: BlogGoal;
}): string {
  if (!args.allowFollowup) return "";
  const cap = LONG_ANSWER * (args.topic.story ? 2 : 1);
  if (args.answer.length >= cap) return "";
  if (answerLooksComplete(args.topic, args.answer)) return "";
  const goal = args.goal ?? "unknown";
  if (args.turn) {
    if (args.turn.enough) return "";
    const f = args.turn.followup.trim();
    if (f && followupFitsTopic(args.topic, f)) return ensureQuestionMark(f);
    return ensureQuestionMark(genericFollowup(args.topic, args.lang, goal));
  }
  if (looksVague(args.answer))
    return ensureQuestionMark(genericFollowup(args.topic, args.lang, goal));
  return "";
}

/** Темы этапа: экспресс, быстрый (по порядку QUICK_TOPICS) или порция глубокого. */
function topicPool(
  stage: "quick" | "deep",
  batch: readonly string[],
  limit?: number,
  goal: BlogGoal = "unknown",
): Topic[] {
  if (stage === "quick") {
    const base = isExpressMode(stage, batch) ? EXPRESS_TOPICS : QUICK_TOPICS;
    const fitted = topicsForGoal(base, goal);
    if (isExpressMode(stage, batch) && limit && limit > 0) return fitted.slice(0, limit);
    return fitted;
  }
  return topicsForGoal(
    DEEP_TOPICS.filter((t) => batch.includes(t.id)),
    goal,
  );
}

/** Следующая тема этапа: быстрый - по порядку QUICK_TOPICS, глубокий - по текущей порции. */
export function nextTopic(
  stage: "quick" | "deep",
  topics: Topics,
  batch: readonly string[],
  limit?: number,
  goal: BlogGoal = "unknown",
): Topic | null {
  const pool = topicPool(stage, batch, limit, goal);
  return pool.find((t) => !topics[t.id] || topics[t.id]?.status === "asked") ?? null;
}

/** Следующая порция глубокой распаковки: ещё не пройденные темы. */
export function nextDeepBatch(topics: Topics, size = DEEP_BATCH, goal: BlogGoal = "unknown"): TopicId[] {
  return topicsForGoal(DEEP_TOPICS, goal)
    .filter((t) => !topics[t.id] || topics[t.id]?.status === "asked")
    .slice(0, size)
    .map((t) => t.id);
}

export function deepLeft(topics: Topics, goal: BlogGoal = "unknown"): number {
  return topicsForGoal(DEEP_TOPICS, goal).filter((t) => !topics[t.id] || topics[t.id]?.status === "asked")
    .length;
}

export function stageProgress(
  stage: "quick" | "deep",
  topics: Topics,
  batch: readonly string[],
  limit?: number,
  goal: BlogGoal = "unknown",
) {
  const pool = topicPool(stage, batch, limit, goal);
  const done = pool.filter(
    (t) => topics[t.id]?.status === "done" || topics[t.id]?.status === "skipped",
  ).length;
  return { done, total: pool.length };
}

export function parseTopics(raw: unknown): Topics {
  const out: Topics = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!topicById(k) || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const status = o["status"] === "done" || o["status"] === "skipped" ? o["status"] : "asked";
    out[k as TopicId] = {
      status,
      followups: typeof o["followups"] === "number" ? o["followups"] : 0,
    };
  }
  return out;
}

export function parseCurrent(raw: unknown): CurrentQuestion | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const topic = typeof o["topic"] === "string" ? topicById(o["topic"]) : undefined;
  const text = cleanText(o["text"], 600);
  if (!topic || !text) return null;
  const ack = cleanText(o["ack"], 300);
  const aside = cleanAnswer(o["aside"]);
  return {
    topic: topic.id,
    text,
    followup: o["followup"] === true,
    ...(ack ? { ack } : {}),
    ...(aside ? { aside } : {}),
  };
}

// ───────────────────────── Профиль автора ─────────────────────────

/** Пункт профиля и номера ответов, на которых он держится (1..N по порядку ответов; 0 - написал сам автор). */
export type Item = { text: string; src: number[] };
export type Story = {
  title: string;
  sharp: string;
  ending: string;
  failure: string;
  src: number[];
};
export type NowAfter = { now: string; after: string; src: number[] };

export type AuthorProfile = {
  summary: Item;
  about: Item;
  offer: Item;
  client: Item;
  pains: Item[];
  desires: Item[];
  nowAfter: NowAfter[];
  tried: Item[];
  fears: Item[];
  faq: Item[];
  stories: Story[];
  results: Item[];
  myths: Item[];
  tone: Item;
  taboo: Item[];
  generatedAt: string;
  /** Профиль собран экспресс-распаковкой: черновик без полной привязки к нише. */
  draft?: boolean;
  /** Результат экспресса: хуки-заголовки, текст на подложку и призыв (вместо готовых сценариев). */
  kit?: ExpressKit;
};

/**
 * Результат экспресса (1.284): вместо готовых сценариев роликов - хуки-заголовки с коротким описанием,
 * тексты на сценарные подложки (3 абзаца в лимитах «Цеха») и призыв к действию на страницу человека.
 * Лежит в jsonb профиля (миграция не нужна), не затирает уже сохранённые сценарии.
 */
export type ExpressKit = {
  hooks: { title: string; desc: string }[];
  stories: { paragraphs: string[] }[];
  cta: string[];
  generatedAt: string;
};
export const KIT_HOOK_MAX = 110;
export const KIT_DESC_MAX = 170;
export const KIT_CTA_MAX = 200;

export function parseExpressKit(raw: unknown): ExpressKit | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const hooks = (Array.isArray(r["hooks"]) ? (r["hooks"] as unknown[]) : [])
    .map((h) => {
      const o = h && typeof h === "object" ? (h as Record<string, unknown>) : {};
      return {
        title: sanitizeDashes(cleanText(o["title"], KIT_HOOK_MAX + 40)).trim(),
        desc: sanitizeDashes(cleanText(o["desc"], KIT_DESC_MAX + 40)).trim(),
      };
    })
    .filter((h) => h.title && h.title.length <= KIT_HOOK_MAX + 20)
    .slice(0, 6);
  const stories = (Array.isArray(r["stories"]) ? (r["stories"] as unknown[]) : [])
    .map((s) => {
      const o = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
      return { paragraphs: normalizeScenarioParagraphs(o["paragraphs"]) };
    })
    .filter((s) => scenarioParagraphProblems(s.paragraphs).length === 0)
    .slice(0, 4);
  const cta = (Array.isArray(r["cta"]) ? (r["cta"] as unknown[]) : [])
    .map((c) => sanitizeDashes(cleanText(c, KIT_CTA_MAX + 40)).trim())
    .filter((c) => c && c.length <= KIT_CTA_MAX + 20)
    .slice(0, 3);
  if (!hooks.length && !stories.length && !cta.length) return null;
  return {
    hooks,
    stories,
    cta,
    generatedAt: typeof r["generatedAt"] === "string" ? r["generatedAt"] : new Date(0).toISOString(),
  };
}

/** Набор годен, если есть что вставить в «Цех»: хотя бы 3 хука, текст на подложку и призыв. */
export function kitComplete(k: ExpressKit | null | undefined): k is ExpressKit {
  return Boolean(k && k.hooks.length >= 3 && k.stories.length >= 1 && k.cta.length >= 1);
}

/** Описание к ролику из набора: хук, короткое описание и призыв - для заготовки «Цеха» на подложке. */
export function kitCaption(k: ExpressKit, i: number): string {
  const h = k.hooks[i % Math.max(1, k.hooks.length)];
  const c = k.cta[i % Math.max(1, k.cta.length)];
  return [h?.title, h?.desc, c].filter(Boolean).join("\n\n");
}

export const PROFILE_LIST_FIELDS = [
  "pains",
  "desires",
  "tried",
  "fears",
  "faq",
  "results",
  "myths",
  "taboo",
] as const;
export type ProfileListField = (typeof PROFILE_LIST_FIELDS)[number];
export const PROFILE_TEXT_FIELDS = ["summary", "about", "offer", "client", "tone"] as const;
export type ProfileTextField = (typeof PROFILE_TEXT_FIELDS)[number];

const EMPTY_ITEM: Item = { text: "", src: [] };

export function emptyProfile(): AuthorProfile {
  return {
    summary: { ...EMPTY_ITEM },
    about: { ...EMPTY_ITEM },
    offer: { ...EMPTY_ITEM },
    client: { ...EMPTY_ITEM },
    pains: [],
    desires: [],
    nowAfter: [],
    tried: [],
    fears: [],
    faq: [],
    stories: [],
    results: [],
    myths: [],
    tone: { ...EMPTY_ITEM },
    taboo: [],
    generatedAt: new Date(0).toISOString(),
  };
}

function srcList(raw: unknown, maxSrc: number): number[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<number>();
  for (const n of raw) {
    const v = typeof n === "number" ? n : typeof n === "string" ? Number(n) : NaN;
    if (Number.isInteger(v) && v >= 0 && v <= maxSrc) out.add(v);
  }
  return [...out].slice(0, 6);
}

function item(raw: unknown, maxSrc: number, max = 400): Item {
  if (typeof raw === "string") return { text: cleanText(raw, max), src: [] };
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return { text: cleanText(o["text"], max), src: srcList(o["src"], maxSrc) };
}

function items(raw: unknown, maxSrc: number, max = 8): Item[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const r of raw) {
    const it = item(r, maxSrc, 300);
    const key = it.text.toLowerCase();
    if (!it.text || seen.has(key)) continue;
    seen.add(key);
    out.push(it);
    if (out.length >= max) break;
  }
  return out;
}

/** Профиль из базы или от модели. maxSrc - сколько ответов есть (номера больше - не источники). */
export function parseAuthorProfile(raw: unknown, maxSrc = 999): AuthorProfile | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const stories: Story[] = Array.isArray(r["stories"])
    ? (r["stories"] as unknown[])
        .map((s) => {
          const o = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
          return {
            title: cleanText(o["title"], 200),
            sharp: cleanText(o["sharp"], 400),
            ending: cleanText(o["ending"], 400),
            failure: cleanText(o["failure"], 400),
            src: srcList(o["src"], maxSrc),
          };
        })
        .filter((s) => s.title || s.sharp)
        .slice(0, 5)
    : [];
  const nowAfter: NowAfter[] = Array.isArray(r["nowAfter"])
    ? (r["nowAfter"] as unknown[])
        .map((s) => {
          const o = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
          return {
            now: cleanText(o["now"], 300),
            after: cleanText(o["after"], 300),
            src: srcList(o["src"], maxSrc),
          };
        })
        .filter((s) => s.now || s.after)
        .slice(0, 4)
    : [];
  const p: AuthorProfile = {
    summary: item(r["summary"], maxSrc, 600),
    about: item(r["about"], maxSrc, 600),
    offer: item(r["offer"], maxSrc),
    client: item(r["client"], maxSrc, 600),
    pains: items(r["pains"], maxSrc, 10),
    desires: items(r["desires"], maxSrc),
    nowAfter,
    tried: items(r["tried"], maxSrc),
    fears: items(r["fears"], maxSrc),
    faq: items(r["faq"], maxSrc),
    stories,
    results: items(r["results"], maxSrc),
    myths: items(r["myths"], maxSrc),
    tone: item(r["tone"], maxSrc, 300),
    taboo: items(r["taboo"], maxSrc),
    generatedAt:
      typeof r["generatedAt"] === "string" ? r["generatedAt"] : new Date(0).toISOString(),
    ...(r["draft"] === true ? { draft: true } : {}),
    ...(parseExpressKit(r["kit"]) ? { kit: parseExpressKit(r["kit"])! } : {}),
  };
  if (!p.about.text && !p.offer.text && p.pains.length === 0) return null;
  return p;
}

function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => n.replace(",", "."));
}

function markUnclear(text: string): string {
  return text.includes(UNCLEAR) ? text : `${text} ${UNCLEAR}`;
}

/**
 * Проверка кодом: каждый пункт должен держаться на ответах человека.
 * - нет источника (и это не правка самого автора, src 0) - пункт выбрасываем;
 * - цифра, которой нет в ответах-источниках, - помечаем «[уточнить]» (цифры не выдумываем);
 * - в историях без острого момента или финала - «[уточнить]» вместо пустоты.
 * answers - тексты ответов по порядку (номер 1 = answers[0]).
 */
export function verifyProfile(p: AuthorProfile, answers: readonly string[]): AuthorProfile {
  const srcText = (src: number[]) =>
    src
      .filter((n) => n >= 1)
      .map((n) => answers[n - 1] ?? "")
      .join(" \n ");
  const valid = (src: number[]) =>
    src.includes(0) || src.some((n) => n >= 1 && n <= answers.length);
  const checkText = (text: string, src: number[]): string | null => {
    if (!text) return text;
    if (text === UNCLEAR) return text;
    if (!valid(src)) return null;
    if (src.includes(0)) return text;
    const source = srcText(src).replace(/\s+/g, "");
    const bad = numbersIn(text).some(
      (n) => !source.replace(",", ".").includes(n) && !source.includes(n.replace(".", ",")),
    );
    return bad ? markUnclear(text) : text;
  };
  const one = (it: Item): Item => {
    const t = checkText(it.text, it.src);
    return t === null ? { text: "", src: [] } : { text: t, src: it.src };
  };
  const many = (list: Item[]): Item[] => list.map(one).filter((it) => it.text);
  return {
    ...p,
    summary: one(p.summary),
    about: one(p.about),
    offer: one(p.offer),
    client: one(p.client),
    tone: one(p.tone),
    pains: many(p.pains),
    desires: many(p.desires),
    tried: many(p.tried),
    fears: many(p.fears),
    faq: many(p.faq),
    results: many(p.results),
    myths: many(p.myths),
    taboo: many(p.taboo),
    nowAfter: p.nowAfter
      .filter((x) => valid(x.src))
      .map((x) => ({
        now: checkText(x.now, x.src) ?? "",
        after: checkText(x.after, x.src) || UNCLEAR,
        src: x.src,
      }))
      .filter((x) => x.now),
    stories: p.stories
      .filter((s) => valid(s.src))
      .map((s) => ({
        title: checkText(s.title, s.src) ?? "",
        sharp: checkText(s.sharp, s.src) || UNCLEAR,
        ending: checkText(s.ending, s.src) || UNCLEAR,
        failure: checkText(s.failure, s.src) ?? "",
        src: s.src,
      }))
      .filter((s) => s.title),
  };
}

/** Слова текста для сопоставления с ответами: строчные, от 4 букв, обрезанные до 4 знаков (грубое сравнение по корню). */
function stems(text: string): Set<string> {
  const out = new Set<string>();
  for (const w of text.toLowerCase().split(/[^a-zа-яё0-9]+/i))
    if (w.length >= 4 || /^\d+$/.test(w)) out.add(w.slice(0, 4));
  return out;
}

/**
 * Модель верно собрала профиль, но номера ответов в src указала мимо (за пределами списка или пустые):
 * parseAuthorProfile их отбрасывает, а проверка кодом выкидывает пункты без источника - профиль выходит пустым.
 * Здесь пункту без источника подбираем ответы по общим словам; нет общих слов - источник не ставим (пункт отсеется как выдумка).
 */
export function attachSources(p: AuthorProfile, answers: readonly string[]): AuthorProfile {
  const stem = answers.map((a) => stems(a));
  const find = (text: string): number[] => {
    const t = stems(text.replace(UNCLEAR, ""));
    if (t.size === 0) return [];
    const scored = stem
      .map((s, i) => ({ n: i + 1, hit: [...t].filter((w) => s.has(w)).length }))
      // Одного общего корня мало (случайное совпадение): нужно два, а у короткого пункта - хотя бы один.
      .filter((x) => x.hit >= 2 || (t.size <= 2 && x.hit >= 1))
      .sort((a, b) => b.hit - a.hit || a.n - b.n)
      .slice(0, 2)
      .map((x) => x.n);
    return scored.sort((a, b) => a - b);
  };
  const one = (it: Item): Item => (it.text && it.src.length === 0 ? { text: it.text, src: find(it.text) } : it);
  const next: AuthorProfile = { ...p };
  for (const f of PROFILE_TEXT_FIELDS) next[f] = one(p[f]);
  for (const f of PROFILE_LIST_FIELDS) next[f] = p[f].map(one);
  next.stories = p.stories.map((s) =>
    s.src.length === 0 ? { ...s, src: find([s.title, s.failure, s.sharp, s.ending].join(" ")) } : s,
  );
  next.nowAfter = p.nowAfter.map((s) => (s.src.length === 0 ? { ...s, src: find(`${s.now} ${s.after}`) } : s));
  return next;
}

/** В профиле нет ни одного пункта (после проверки всё отсеялось): сохранять такой нельзя - он не читается обратно. */
export function profileIsEmpty(p: AuthorProfile): boolean {
  return (
    !p.about.text &&
    !p.offer.text &&
    !p.client.text &&
    !p.summary.text &&
    PROFILE_LIST_FIELDS.every((f) => p[f].length === 0) &&
    p.stories.length === 0 &&
    p.nowAfter.length === 0
  );
}

/** Применить вердикт второй проверки: no - убрать, partial - пометить «[уточнить]». Ключи вида pains.0, about, stories.1. */
export function applyVerdicts(
  p: AuthorProfile,
  verdicts: Record<string, "yes" | "partial" | "no">,
): AuthorProfile {
  const next: AuthorProfile = JSON.parse(JSON.stringify(p)) as AuthorProfile;
  const fix = (key: string, it: { text: string; src: number[] }) => {
    const v = verdicts[key];
    if (!v || it.src.includes(0)) return it;
    if (v === "no") return { ...it, text: "" };
    if (v === "partial") return { ...it, text: markUnclear(it.text) };
    return it;
  };
  for (const f of PROFILE_TEXT_FIELDS) next[f] = fix(f, next[f]);
  for (const f of PROFILE_LIST_FIELDS)
    next[f] = next[f].map((it, i) => fix(`${f}.${i}`, it)).filter((it) => it.text);
  next.stories = next.stories
    .map((s, i) => {
      const v = verdicts[`stories.${i}`];
      if (v === "no") return null;
      if (v === "partial") return { ...s, title: markUnclear(s.title) };
      return s;
    })
    .filter((s): s is Story => s !== null);
  next.nowAfter = next.nowAfter
    .map((s, i) => {
      const v = verdicts[`nowAfter.${i}`];
      if (v === "no") return null;
      if (v === "partial") return { ...s, now: markUnclear(s.now) };
      return s;
    })
    .filter((s): s is NowAfter => s !== null);
  return next;
}

/** Плоский список пунктов для второй проверки: ключ, текст, цитаты-источники. */
export function profileClaims(p: AuthorProfile): { key: string; text: string; src: number[] }[] {
  const out: { key: string; text: string; src: number[] }[] = [];
  for (const f of PROFILE_TEXT_FIELDS)
    if (p[f].text && !p[f].src.includes(0)) out.push({ key: f, text: p[f].text, src: p[f].src });
  for (const f of PROFILE_LIST_FIELDS)
    p[f].forEach((it, i) => {
      if (!it.src.includes(0)) out.push({ key: `${f}.${i}`, text: it.text, src: it.src });
    });
  p.stories.forEach((s, i) => {
    if (!s.src.includes(0))
      out.push({
        key: `stories.${i}`,
        text: `${s.title}. Острый момент: ${s.sharp}. Финал: ${s.ending}. Провал: ${s.failure}`,
        src: s.src,
      });
  });
  p.nowAfter.forEach((s, i) => {
    if (!s.src.includes(0))
      out.push({ key: `nowAfter.${i}`, text: `Сейчас: ${s.now}. Потом: ${s.after}`, src: s.src });
  });
  return out;
}

const realText = (s: string) => s.replace(UNCLEAR, "").trim();

/** Профиль -> формат полной распаковки, чтобы его подхватили все промпты (хуки, заголовки, описания, сценарии). */
export function authorToUnpackProfile(p: AuthorProfile): UnpackProfile {
  const texts = (list: Item[]) => list.map((x) => realText(x.text)).filter(Boolean);
  return {
    summary: realText(p.summary.text) || realText(p.about.text),
    direction: realText(p.offer.text).slice(0, 160),
    positioning: [realText(p.about.text), realText(p.offer.text)].filter(Boolean).join(". "),
    idealClient: realText(p.client.text),
    pains: texts(p.pains),
    desires: texts(p.desires),
    objections: [...texts(p.fears), ...texts(p.tried).map((t) => `Уже пробовал: ${t}`)].slice(0, 8),
    triggers: [],
    language: texts(p.pains).slice(0, 10),
    competitors: [],
    differentiators: [],
    voice: { tone: realText(p.tone.text), words: [], avoid: texts(p.taboo) },
    // Хуки из экспресса идут в «Цех» запасом для хуков-заголовков.
    hookAngles: (p.kit?.hooks ?? []).map((h) => h.title).filter((t) => t.length <= 140),
    assumptions: [],
    stories: p.stories
      .filter((s) => realText(s.title))
      .map((s) =>
        [
          realText(s.title),
          s.failure && `провал: ${realText(s.failure)}`,
          realText(s.sharp) && `острый момент: ${realText(s.sharp)}`,
          realText(s.ending) && `финал: ${realText(s.ending)}`,
        ]
          .filter(Boolean)
          .join("; "),
      ),
    results: texts(p.results),
    myths: texts(p.myths),
    nowAfter: p.nowAfter.map((x) => `сейчас: ${realText(x.now)} -> потом: ${realText(x.after)}`),
    faq: texts(p.faq),
    generatedAt: p.generatedAt,
  };
}

/** Поля «Ниши» из подтверждённого профиля: «Ниша» заполняется сама, руками - по желанию. */
export function nicheFromAuthor(p: AuthorProfile): {
  about: string;
  product: string;
  audience: string;
  notes: string[];
} {
  const r = (s: string) => realText(s);
  const listText = (s: string) => realText(s).replace(/[.;\s]+$/, "");
  const notes: string[] = [];
  const pains = p.pains.map((x) => listText(x.text)).filter(Boolean);
  const fears = p.fears.map((x) => listText(x.text)).filter(Boolean);
  const desires = p.desires.map((x) => listText(x.text)).filter(Boolean);
  if (pains.length) notes.push(`Боли аудитории: ${pains.slice(0, 4).join("; ")}`.slice(0, 300));
  if (desires.length)
    notes.push(`Желания аудитории: ${desires.slice(0, 3).join("; ")}`.slice(0, 300));
  if (fears.length) notes.push(`Сомнения аудитории: ${fears.slice(0, 3).join("; ")}`.slice(0, 300));
  if (r(p.tone.text)) notes.push(`Голос и стиль: ${r(p.tone.text)}`.slice(0, 300));
  return {
    about: (r(p.about.text) || r(p.summary.text)).slice(0, 600),
    product: r(p.offer.text).slice(0, 160),
    audience: r(p.client.text).slice(0, 200),
    notes,
  };
}

/** Правка профиля человеком: тексты меняются, у изменённого пункта источник «0» (написал сам). */
export function mergeEdited(prev: AuthorProfile, edited: AuthorProfile): AuthorProfile {
  const sameText = (a: string, b: string) => a.trim() === b.trim();
  const keepSrc = (it: Item, old: Item[]): Item => {
    const hit = old.find((o) => sameText(o.text, it.text));
    return { text: cleanText(it.text, 400), src: hit ? hit.src : [0] };
  };
  const out: AuthorProfile = { ...edited, generatedAt: prev.generatedAt };
  if (prev.draft) out.draft = true;
  else delete out.draft;
  if (prev.kit) out.kit = prev.kit;
  else delete out.kit;
  for (const f of PROFILE_TEXT_FIELDS) out[f] = keepSrc(edited[f], [prev[f]]);
  for (const f of PROFILE_LIST_FIELDS)
    out[f] = edited[f].filter((x) => x.text.trim()).map((x) => keepSrc(x, prev[f]));
  out.stories = edited.stories
    .filter((s) => s.title.trim())
    .map((s) => {
      const old = prev.stories.find(
        (o) =>
          sameText(o.title, s.title) && sameText(o.sharp, s.sharp) && sameText(o.ending, s.ending),
      );
      return { ...s, src: old ? old.src : [0] };
    });
  out.nowAfter = edited.nowAfter
    .filter((s) => s.now.trim())
    .map((s) => {
      const old = prev.nowAfter.find((o) => sameText(o.now, s.now) && sameText(o.after, s.after));
      return { ...s, src: old ? old.src : [0] };
    });
  return out;
}

// ───────────────────────── Сценарии ─────────────────────────

export type ScenarioType = "story" | "myth" | "mistake" | "faq" | "opinion";
export const SCENARIO_TYPES: ScenarioType[] = ["story", "myth", "mistake", "faq", "opinion"];
export const SCENARIO_TYPE_LABEL: Record<ScenarioType, string> = {
  story: "История из жизни",
  myth: "Разрушение мифа",
  mistake: "Ошибка, которую делают все",
  faq: "Ответ на частый вопрос",
  opinion: "Мнение против большинства",
};

export const LAW_LABELS = [
  "Беда в первой фразе",
  "Незакрытый вопрос, ответ в последней трети",
  "Сначала экшен, потом предыстория",
  "Качели «как сейчас / как могло бы быть»",
  "Попытки, а не победы",
] as const;

/**
 * Какие законы нужны в каком ролике: 1 и 2 - везде, 3/4/5 - каждый минимум в двух роликах.
 * Индекс = номер сценария (0..4), по типу SCENARIO_TYPES.
 */
export const LAW_PLAN: Record<ScenarioType, number[]> = {
  story: [1, 2, 3, 5],
  myth: [1, 2, 4],
  mistake: [1, 2, 4, 5],
  faq: [1, 2, 3],
  opinion: [1, 2, 4, 5],
};

export type Hook = {
  phrase: string;
  screen: string;
  action: string;
  kind: "trouble" | "action" | "question";
};
export type Segment = {
  from: number;
  to: number;
  part: string;
  text: string;
  screen: string;
  cut: string;
};
export type Scenario = {
  type: ScenarioType;
  title: string;
  pain: string;
  laws: number[];
  hooks: Hook[];
  openQuestion: string;
  segments: Segment[];
  ctaWord: string;
  caption: string;
  /** Результат проверки законов кодом: ✅ / ❌ / «-» (не нужен). */
  checks: ("ok" | "fail" | "na")[];
  words: number;
  duration: number;
};

export const BANNED_WORDS = [
  "уникальн",
  "эффективн",
  "в современном мире",
  "давайте разберёмся",
  "давайте разберемся",
];
const GREETING =
  /^(привет|всем привет|здравствуй|добрый день|меня зовут|сегодня (я )?расскаж|расскажу|в этом (видео|ролике))/i;

export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Убрать запрещённые слова и длинные тире (код, а не просьба к модели). */
export function scrubCopy(text: string): string {
  let t = sanitizeDashes(text);
  t = t.replace(/давайте разбер[её]мся[,.!]?\s*/gi, "").replace(/в современном мире,?\s*/gi, "");
  t = t.replace(/\s*уникальн[а-яё]*\s*/gi, " ").replace(/\s*эффективн[а-яё]*\s*/gi, " ");
  return t.replace(/\s{2,}/g, " ").trim();
}

/**
 * Проверка сценария по законам кодом.
 * 1 - первая фраза хука не приветствие и не «расскажу про…»;
 * 2 - есть незакрытый вопрос, а ответ (часть payoff) начинается не раньше 60% хронометража;
 * 3 - первая часть - экшен (hook kind action в сценарии) и есть возврат назад («а началось…»);
 * 4 - есть часть swing с «сейчас» и «могло бы/а мог бы/будет»;
 * 5 - есть часть attempts с попыткой или провалом.
 */
export function checkScenario(
  s: Pick<Scenario, "type" | "segments" | "openQuestion" | "hooks">,
): ("ok" | "fail" | "na")[] {
  const plan = LAW_PLAN[s.type];
  const segs = s.segments;
  const duration = segs.length ? Math.max(...segs.map((x) => x.to)) : 0;
  const first = segs[0]?.text ?? "";
  const all = segs
    .map((x) => x.text)
    .join(" ")
    .toLowerCase();
  const has = (part: string) => segs.find((x) => x.part === part);
  const law: boolean[] = [
    Boolean(first) && !GREETING.test(first.trim()),
    Boolean(s.openQuestion) &&
      Boolean(has("payoff")) &&
      (has("payoff")?.from ?? 0) >= duration * 0.6,
    (segs[0]?.part === "hook" &&
      /началось|а начиналось|за (\S+ )?(день|неделю|месяц|год) до|вернусь назад|а было так|до этого/.test(
        all,
      )) ||
      false,
    Boolean(has("swing")) &&
      /сейчас/.test(all) &&
      /(мог(ла|ли|) бы|будет|будешь|а могло|представь)/.test(all),
    Boolean(has("attempts")) &&
      /(пробовал|пробовала|пробовали|ошиб|провал|не сработ|не получил|заново|сорвал|потерял)/.test(
        all,
      ),
  ];
  return law.map((ok, i) => (plan.includes(i + 1) ? (ok ? "ok" : "fail") : ok ? "ok" : "na"));
}

export function parseScenario(raw: unknown, type: ScenarioType): Scenario | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const hooks: Hook[] = Array.isArray(r["hooks"])
    ? (r["hooks"] as unknown[])
        .map((h) => {
          const o = h && typeof h === "object" ? (h as Record<string, unknown>) : {};
          const kind = o["kind"] === "action" || o["kind"] === "question" ? o["kind"] : "trouble";
          return {
            phrase: scrubCopy(cleanText(o["phrase"], 200)),
            screen: scrubCopy(cleanText(o["screen"], 80)),
            action: scrubCopy(cleanText(o["action"], 160)),
            kind: kind as Hook["kind"],
          };
        })
        .filter((h) => h.phrase)
        .slice(0, 3)
    : [];
  let t = 0;
  const segments: Segment[] = Array.isArray(r["segments"])
    ? (r["segments"] as unknown[])
        .map((g) => {
          const o = g && typeof g === "object" ? (g as Record<string, unknown>) : {};
          const from = Math.max(t, Math.round(Number(o["from"]) || t));
          const to = Math.max(from + 1, Math.round(Number(o["to"]) || from + 3));
          t = to;
          return {
            from,
            to,
            part: cleanText(o["part"], 20),
            text: scrubCopy(cleanText(o["text"], 500)),
            screen: scrubCopy(cleanText(o["screen"], 80)),
            cut: scrubCopy(cleanText(o["cut"], 120)),
          };
        })
        .filter((g) => g.text)
        .slice(0, 9)
    : [];
  if (hooks.length === 0 || segments.length < 3) return null;
  const base = {
    type,
    title: scrubCopy(cleanText(r["title"], 120)),
    pain: scrubCopy(cleanText(r["pain"], 240)),
    laws: LAW_PLAN[type],
    hooks,
    openQuestion: scrubCopy(cleanText(r["openQuestion"], 200)),
    segments,
    ctaWord: cleanText(r["ctaWord"], 30).replace(/[«»"]/g, "").toUpperCase(),
    caption: scrubCopy(
      typeof r["caption"] === "string"
        ? sanitizeDashes(r["caption"])
            .replace(/\n{3,}/g, "\n\n")
            .trim()
            .slice(0, 600)
        : "",
    ),
  };
  return {
    ...base,
    checks: checkScenario(base),
    words: countWords(segments.map((x) => x.text).join(" ")),
    duration: segments.length ? Math.max(...segments.map((x) => x.to)) : 0,
  };
}

export function scenarioPassed(s: Scenario): boolean {
  return !s.checks.includes("fail");
}

/** Какой ролик снять первым: история с пройденной проверкой, иначе любой без ❌. */
export function firstToShoot(list: Scenario[]): number {
  const story = list.findIndex((s) => s.type === "story" && scenarioPassed(s));
  if (story >= 0) return story;
  const ok = list.findIndex(scenarioPassed);
  return ok >= 0 ? ok : 0;
}

export function parseScenarios(raw: unknown): Scenario[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => {
      const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
      const type = SCENARIO_TYPES.includes(o["type"] as ScenarioType)
        ? (o["type"] as ScenarioType)
        : "story";
      return parseScenario(o, type);
    })
    .filter((x): x is Scenario => x !== null);
}

// ───────────────────────── Реплика не по вопросу (1.355) ─────────────────────────

/**
 * Человек в интервью иногда пишет не ответ, а вопрос к OKI или растерянность:
 * «Что делаем?», «чё делаем», «зачем это?», «не понял». Раньше такая реплика сохранялась
 * как ответ и интервью шло дальше. Теперь её распознаём ДО сохранения: не записываем,
 * не двигаем счётчик, коротко объясняем, что делаем сейчас, и повторяем тот же вопрос.
 */
export type ReplyCheck = "answer" | "not_answer" | "unsure";

/** Короткая тема вопроса для фразы «вопрос N из M - про ...». */
export const TOPIC_ABOUT: Record<TopicId, { ru: string; en: string }> = {
  who: { ru: "тебя и чем ты занимаешься", en: "you and what you do" },
  offer: { ru: "то, что ты продаешь и кому", en: "what you sell and to whom" },
  client: { ru: "момент, когда тебя открывают или пишут", en: "when people open your video or write to you" },
  pain: { ru: "проблему зрителя или клиента", en: "the problem of the viewer or client" },
  now_after: { ru: "день клиента сейчас и после", en: "your client's day now and after" },
  story: { ru: "одну историю, где сначала не получалось", en: "one story where things didn't work at first" },
  voice: { ru: "то, как ты говоришь", en: "how you talk" },
  tried: { ru: "то, что клиент уже пробовал", en: "what the client already tried" },
  fears: { ru: "страхи и сомнения клиента", en: "the client's fears and doubts" },
  faq: { ru: "частые вопросы клиентов", en: "frequent client questions" },
  results: { ru: "твои сильные результаты", en: "your strongest results" },
  myths: { ru: "мифы в твоей сфере", en: "myths in your field" },
  story_client: { ru: "историю клиента, которой ты гордишься", en: "a client story you're proud of" },
  story_fail: { ru: "провал и что из него вышло", en: "a failure and what came out of it" },
  why_you: { ru: "то, почему выбирают тебя", en: "why clients choose you" },
  price: { ru: "то, что говорят про цену", en: "what people say about the price" },
  first_client: { ru: "твоего первого клиента", en: "your first client" },
  day: { ru: "твой обычный рабочий день", en: "your normal workday" },
  dream: { ru: "твоего идеального клиента", en: "your ideal client" },
  words: { ru: "твои слова и фразы", en: "your words and phrases" },
  taboo: { ru: "темы, которые нельзя показывать", en: "topics you can't show" },
  goal: { ru: "то, зачем тебе ролики и какое целевое действие", en: "why you need the videos and the target action" },
};

function normReply(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»"'`()]/g, " ")
    .replace(/[!.,;:…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Реплики, которые целиком являются вопросом к OKI или растерянностью. */
const META_EXACT = new Set([
  "что делаем",
  "че делаем",
  "чо делаем",
  "шо делаем",
  "что мы делаем",
  "че мы делаем",
  "что делаем дальше",
  "че делаем дальше",
  "что делаем сейчас",
  "что делать",
  "че делать",
  "что делать дальше",
  "что мне делать",
  "что тут делать",
  "что здесь делать",
  "и что дальше",
  "что дальше",
  "дальше что",
  "а дальше что",
  "ну и что",
  "и что",
  "что",
  "че",
  "чо",
  "а",
  "ну",
  "хм",
  "что это",
  "а что это",
  "что это такое",
  "это что",
  "че это",
  "что происходит",
  "зачем",
  "зачем это",
  "а зачем",
  "а зачем это",
  "это зачем",
  "а это зачем",
  "зачем все это",
  "зачем мы это делаем",
  "для чего это",
  "для чего",
  "не понял",
  "не поняла",
  "не понимаю",
  "я не понял",
  "я не поняла",
  "я не понимаю",
  "ничего не понял",
  "ничего не поняла",
  "непонятно",
  "не ясно",
  "неясно",
  "что писать",
  "че писать",
  "что мне писать",
  "что тут писать",
  "что здесь писать",
  "что написать",
  "что мне написать",
  "что отвечать",
  "что ответить",
  "что мне ответить",
  "как отвечать",
  "как ответить",
  "какой вопрос",
  "повтори",
  "повтори вопрос",
  "объясни",
  "поясни",
  "привет",
  "здравствуйте",
  "здравствуй",
  "хай",
  // en
  "what are we doing",
  "what do we do",
  "what now",
  "what's next",
  "whats next",
  "what",
  "huh",
  "why",
  "why is this",
  "what's this",
  "whats this",
  "what is this",
  "i don't understand",
  "i dont understand",
  "don't understand",
  "dont understand",
  "what should i write",
  "what do i write",
  "what should i say",
  "hello",
  "hi",
]);

/** Начало реплики - явный вопрос к OKI о процессе («что делаем, не пойму зачем это»). */
const META_START =
  /^(а |ну |и )?(что|че|чо|шо) (мы |тут |здесь )?(делаем|делать)\b|^(а |ну )?(зачем|для чего) (это|мы|тут|все это|вообще)\b|^(я )?(ничего )?не (понял|поняла|понимаю)\b|^(что|че) (мне |тут |здесь )?(писать|написать|отвечать|ответить)\b|^(what are we doing|what do we do|i don'?t understand)\b/;

/** Слова вопроса к собеседнику в начале фразы - повод проверить моделью. */
const INTERROGATIVE_START =
  /^(а |ну |и )?(что|че|чо|как|зачем|почему|кто|где|когда|куда|сколько|можно|можешь|какой|какая|какие|это|what|why|how|who|can|could)\b/;

/**
 * Быстрая проверка без модели: "not_answer" - явный вопрос к OKI / растерянность,
 * "unsure" - похоже на вопрос (есть «?»), пусть решит модель, "answer" - обычный ответ.
 * Вопрос внутри ответа (слова клиента: «пишут: почему я не худею?») - это ответ.
 */
export function heuristicReplyCheck(raw: string): ReplyCheck {
  const n = normReply(raw);
  const core = n.replace(/\?/g, " ").replace(/\s+/g, " ").trim();
  if (!core) return "not_answer";
  if (META_EXACT.has(core)) return "not_answer";
  const words = core.split(" ").length;
  if (words <= 9 && META_START.test(core)) return "not_answer";
  if (n.includes("?") && words <= 14 && INTERROGATIVE_START.test(core)) return "unsure";
  if (n.includes("?") && words <= 4) return "unsure";
  return "answer";
}

/** Объяснение «что делаем сейчас» + что дальше. Строго про текущий вопрос, без советов. */
export function unpackTaskReply(args: {
  topic: TopicId;
  n: number;
  total: number;
  lang?: "ru" | "en";
}): string {
  const about = TOPIC_ABOUT[args.topic] ?? TOPIC_ABOUT.who;
  if (args.lang === "en")
    return sanitizeDashes(
      `We're building your knowledge base about you: question ${args.n} of ${args.total} - about ${about.en}. Answer in your own words and we'll move on.`,
    );
  return sanitizeDashes(
    `Собираем твою базу знаний о тебе: вопрос ${args.n} из ${args.total} - про ${about.ru}. Ответь своими словами, и идём дальше.`,
  );
}

/** Решение по ходу интервью, которое принимает код (порядок тем и счётчик - только код). */
export type TurnAction = "save" | "clarify" | "skip";

const SKIP_RE =
  /^(пропусти|пропустить|пропускаем|пропустим|дальше|следующий|skip|next|pass)( вопрос| this| it)?$/;

export function looksLikeSkip(raw: string): boolean {
  const core = raw
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[!?.,…]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return SKIP_RE.test(core);
}

/**
 * Сводим подсказку быстрой проверки и ответ модели.
 * - Явный «пропустить» текстом -> skip.
 * - Быстрая проверка уверена, что это вопрос к OKI («чё делаем») -> clarify, даже если модель считает иначе.
 * - Модель не ответила -> решаем по подсказке (unsure считаем ответом, чтобы не потерять ответ).
 * - Иначе - по модели: skip / is_answer=false -> clarify / иначе save.
 */
export function decideTurnAction(
  reply: string,
  hint: ReplyCheck,
  turn: { intent: string; is_answer: boolean } | null,
): TurnAction {
  if (looksLikeSkip(reply)) return "skip";
  if (hint === "not_answer") return "clarify";
  if (!turn) return "save";
  if (turn.intent === "skip") return "skip";
  if (!turn.is_answer || turn.intent === "question" || turn.intent === "offtopic" || turn.intent === "smalltalk")
    return "clarify";
  return "save";
}

/** Реплика OKI для «не ответа»: для явных «что делаем/чё делаем/зачем» - строгий текст кода; иначе живой ответ модели, если он есть. */
export function clarifyReply(args: {
  reply: string;
  modelReply?: string | undefined;
  topic: TopicId;
  n: number;
  total: number;
  lang?: "ru" | "en";
}): string {
  const fixed = unpackTaskReply(args);
  if (heuristicReplyCheck(args.reply) === "not_answer") return fixed;
  const m = cleanText(args.modelReply ?? "", 200);
  return m || fixed;
}

/**
 * Реакция OKI над следующим вопросом (1.356). Когда интервью идёт дальше, реакция - одна короткая фраза
 * без вопроса, чтобы спрашивал только следующий нумерованный вопрос. Когда остаёмся на теме с уточнением,
 * единственный вопрос - само уточнение. Поэтому из реакции убираем вопросительные предложения.
 * Если после этого ничего не осталось - короткая нейтральная реакция.
 */
export function reactionOnly(reply: string, lang: "ru" | "en" = "ru", neutral = true): string {
  const text = cleanText(reply, 300);
  if (!text) return "";
  const neutralAck = neutral ? (lang === "en" ? "Got it." : "Понял.") : "";
  const sentences = text.match(/[^.!?…]+(?:[.!?…]+|$)/g) ?? [text];
  const kept = sentences
    .map((x) => x.trim())
    .filter((x) => x && !x.includes("?"));
  const first = kept[0] ?? "";
  // «Идём дальше:» в конце без вопроса - тоже лишнее, следующий вопрос и так ниже.
  const cleaned = first.replace(/[\s,:-]*(идём|идем|давай|переходим)\s+дальше\s*[:.]?\s*$/i, "").trim();
  if (!cleaned) return neutralAck;
  return sanitizeDashes(/[.!…]$/.test(cleaned) ? cleaned : `${cleaned}.`);
}

/** Уточнение OKI - это вопрос: если модель не поставила знак в конце, добавляем «?» (1.358). */
export function ensureQuestionMark(text: string): string {
  const t = text.trim();
  if (!t) return t;
  if (/[.!?…]$/.test(t)) return t;
  return `${t.replace(/[,;:]+$/, "")}?`;
}
