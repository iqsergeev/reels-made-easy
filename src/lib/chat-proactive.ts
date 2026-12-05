/**
 * Проактивные подсказки в «Чате»: помощник сам предлагает следующий шаг по состоянию аккаунта.
 * Чистая логика без React и сервера: выбор подсказки, частота показа, память (localStorage),
 * стартовые вопросы пустого чата, чипы-продолжения после ответа и статус плашки «Цех».
 *
 * Правила (не навязываемся):
 * - одновременно видна одна подсказка;
 * - новая подсказка появляется, только когда прошлая выполнена (состояние изменилось)
 *   или с прошлого показа прошли сутки;
 * - скрытую («Не сейчас») или выполненную подсказку больше никогда не показываем;
 * - формулировка подсказки меняется раз в сутки (ротация), чтобы не повторяться слово в слово.
 *
 * Предлагаем только то, что реально есть в кабинете: «Трендовые ролики» и нарезка видео
 * сейчас скрыты флагами (features.ts), поэтому их здесь нет.
 * Тон: на «ты», коротко, с любопытством и конкретной выгодой; без обещаний числа роликов
 * и просмотров, без названий сторонних сервисов и моделей, только короткое тире.
 */
import type { ChatSectionId } from "./cabinet-chat-links";

type Lang = "ru" | "en";

/** Состояние аккаунта для подсказок (то же, что у следующего задания, плюс пара полей). */
export type ProactiveFacts = {
  direction: boolean;
  backings: number;
  reels: number;
  /** Ролики «Цеха» с этапом «Ждёт проверки» (src/lib/workshop-stages.ts) - ждут кнопки «Подтвердить». */
  awaiting: number;
  socials: number;
  /** Сколько ботов «Кодовые слова» уже настроено. */
  keywordBots: number;
  /** Ролики в плане (ещё не вышли). Нет поля - данных нет, подсказку про план не показываем. */
  planned?: number;
  /** Сколько роликов уже вышло. */
  published?: number;
};

export type ProactiveHintId =
  "direction" | "backings" | "build" | "approve" | "socials" | "plan" | "keywords" | "stats";

export type ProactiveChip =
  | { kind: "section"; label: string; section: ChatSectionId }
  | { kind: "ask"; label: string; question: string };

export type ProactiveHint = {
  id: ProactiveHintId;
  text: string;
  chips: ProactiveChip[];
};

type HintSpec = {
  /** Варианты формулировки: меняются по дням. */
  texts: Record<Lang, string[]>;
  chips: Record<Lang, ProactiveChip[]>;
};

const sec = (label: string, section: ChatSectionId): ProactiveChip => ({
  kind: "section",
  label,
  section,
});
const ask = (label: string, question = label): ProactiveChip => ({ kind: "ask", label, question });

/** Тексты подсказок: на «ты», короткое тире, без обещаний числа роликов. */
export const PROACTIVE_HINTS: Record<ProactiveHintId, HintSpec> = {
  direction: {
    texts: {
      ru: [
        "Минута на нишу - и хуки в твоих роликах зазвучат как твои. Расскажешь, чем занимаешься?",
        "Хочу, чтобы заголовки били точно в твою аудиторию. Скажи, что продаёшь и кому - подберу хуки под это.",
        "Пока я не знаю твою нишу, хуки выходят общими. Подскажешь, чем ты занимаешься?",
      ],
      en: [
        "One minute on your niche - and the hooks in your reels will sound like you. What do you do?",
        "I want your headlines to hit your audience dead on. Tell me what you sell and to whom - I'll pick hooks for it.",
        "Until I know your niche, the hooks come out generic. Mind telling me what you do?",
      ],
    },
    chips: {
      ru: [
        sec("Заполнить нишу", "direction"),
        ask("Зачем нужна ниша?"),
        ask("Какие ниши бывают?", "Какие ниши подходят для роликов?"),
      ],
      en: [
        sec("Set my niche", "direction"),
        ask("Why a niche?", "Why do I need a niche?"),
        ask("What niches work?", "Which niches work for reels?"),
      ],
    },
  },
  backings: {
    texts: {
      ru: [
        "Тут пока пусто, а ролики любят живое лицо. Закинь пару коротких видео, где ты в кадре - из них и соберу рилс.",
        "Подложки - твоя фишка: короткие видео из галереи, поверх лягут хуки. Загрузим в «Цехе»?",
        "Один шаг до первого ролика: загрузи видео, где ты в кадре. Хоть снятое на телефон на ходу.",
      ],
      en: [
        "It's empty here, and reels love a real face. Drop in a few short clips of you on camera - I'll build a reel from them.",
        "Backings are your signature: short clips from your gallery, hooks go on top. Shall we upload them in the Workshop?",
        "One step to your first reel: upload a clip of you on camera. A quick phone video is fine.",
      ],
    },
    chips: {
      ru: [
        sec("Загрузить подложки", "studio"),
        ask("Какие видео подойдут?", "Какие видео подойдут для подложек?"),
        ask("Можно снять на телефон?", "Можно ли снять подложки на телефон?"),
      ],
      en: [
        sec("Upload backings", "studio"),
        ask("Which clips work?", "Which videos work as backings?"),
        ask("Can I film on my phone?", "Can I film backings on my phone?"),
      ],
    },
  },
  build: {
    texts: {
      ru: [
        "Подложки уже на месте - самое время собрать первый ролик. Обычный с хуком или сценарный с историей, что пробуем?",
        "У тебя всё готово для первого ролика. Загляни в «Цех» - там пара нажатий до результата.",
        "Видео загружены, осталось нажать «Собрать». Хочешь, подскажу, с какого формата начать?",
      ],
      en: [
        "Your backings are in - time to build the first reel. A classic hook reel or a scripted story, which one?",
        "Everything is ready for your first reel. Open the Workshop - a couple of taps to the result.",
        "Clips are uploaded, all that's left is to hit Build. Want a tip on which format to start with?",
      ],
    },
    chips: {
      ru: [
        sec("Собрать ролики в Цехе", "studio"),
        ask("Что такое сценарные ролики?"),
        ask("С чего лучше начать?", "С какого формата лучше начать первый ролик?"),
      ],
      en: [
        sec("Build reels in the Workshop", "studio"),
        ask("What are scenario reels?"),
        ask("Where to start?", "Which format is best for my first reel?"),
      ],
    },
  },
  approve: {
    texts: {
      ru: [
        "В «Цехе» есть ролики, которые ждут проверки - посмотри их, поправь описание и нажми «Подтвердить»: они уйдут в «Библиотеку». Выложить их можно потом в «Медиаплане».",
        "Часть роликов ждёт твоего слова. Загляни в «Цех», поправь описание и жми «Подтвердить» - дальше они в «Библиотеке».",
        "Готовые ролики ждут проверки. Одно нажатие «Подтвердить» - и они твои, в «Библиотеке», а выход настроишь в «Медиаплане».",
      ],
      en: [
        "There are reels in the Workshop waiting for review - check them, tweak the caption and hit Approve: they move to the Library. You can schedule them later in the Media plan.",
        "Some reels are waiting for your word. Open the Workshop, tweak the caption and hit Approve - then they're in the Library.",
        "Ready reels are waiting for review. One tap on Approve and they're yours, in the Library - set their release in the Media plan.",
      ],
    },
    chips: {
      ru: [
        sec("Подтвердить в Цехе", "studio"),
        ask("Как подтвердить ролик?", "Как подтвердить готовый ролик в Цехе?"),
      ],
      en: [
        sec("Approve in the Workshop", "studio"),
        ask("How do I approve a reel?", "How do I approve a ready reel in the Workshop?"),
      ],
    },
  },
  socials: {
    texts: {
      ru: [
        "Подключи Instagram или TikTok - и ролики будут выходить сами по графику, без твоих рук. Займёт пару минут.",
        "Ролики готовы, а выйти им некуда. Подключим Instagram или TikTok?",
        "Подключи соцсеть заранее - и первый ролик сразу встанет в график, а ты займёшься другим.",
      ],
      en: [
        "Connect Instagram or TikTok - and reels go out on schedule by themselves. Takes a couple of minutes.",
        "Your reels are ready but have nowhere to go. Shall we connect Instagram or TikTok?",
        "Connect a social network ahead of time - and your first reel takes its slot right away while you do other things.",
      ],
    },
    chips: {
      ru: [
        sec("Подключить соцсети", "socials"),
        ask("Зачем подключать?", "Зачем подключать соцсети?"),
        ask("Это безопасно?", "Безопасно ли подключать соцсети?"),
      ],
      en: [
        sec("Connect socials", "socials"),
        ask("Why connect?", "Why connect social networks?"),
        ask("Is it safe?", "Is it safe to connect social networks?"),
      ],
    },
  },
  plan: {
    texts: {
      ru: [
        "Ролики готовы и соцсети подключены - остаётся поставить их в «Медиаплан». Тогда выход пойдёт по графику.",
        "В «Медиаплане» пока пусто. Поставим готовые ролики на ближайшие дни?",
      ],
      en: [
        "Reels are ready and socials connected - all that's left is to put them into the Media plan. Then they go out on schedule.",
        "The Media plan is empty so far. Shall we put ready reels on the coming days?",
      ],
    },
    chips: {
      ru: [
        sec("Открыть Медиаплан", "mediaplan"),
        ask("Как работает план?", "Как работает медиаплан и автопилот публикации?"),
      ],
      en: [
        sec("Open Media plan", "mediaplan"),
        ask("How does the plan work?", "How do the Media plan and publishing autopilot work?"),
      ],
    },
  },
  keywords: {
    texts: {
      ru: [
        "Хочешь настроить кодовые слова? Человек пишет слово в комментарии - и сразу получает от тебя сообщение со ссылкой.",
        "Знаешь трюк с кодовым словом? Человек пишет его в комментарии, а ответ со ссылкой уходит сам - вручную отвечать не надо.",
        "Подписчики пишут в комментариях, а ты не успеваешь отвечать? Кодовые слова ответят за тебя, со ссылкой.",
      ],
      en: [
        "Want to set up code words? Someone writes a word in the comments - and instantly gets your message with a link.",
        "Know the code word trick? Someone drops it in the comments and the reply with your link goes out by itself.",
        "Followers comment and you can't keep up? Code words will reply for you, with your link.",
      ],
    },
    chips: {
      ru: [sec("Настроить кодовые слова", "keywords"), ask("Как работают кодовые слова?")],
      en: [sec("Set up code words", "keywords"), ask("How do code words work?")],
    },
  },
  stats: {
    texts: {
      ru: [
        "Часть роликов уже вышла - загляни в «Статистику»: посмотришь, что заходит лучше, и сделаешь больше такого.",
        "Ролики вышли - самое интересное теперь в «Статистике». Посмотрим, какие зашли лучше всего?",
      ],
      en: [
        "Some reels are already out - check Stats to see what works best and make more like it.",
        "Your reels are out - the interesting part now lives in Stats. Shall we see which worked best?",
      ],
    },
    chips: {
      ru: [sec("Открыть статистику", "stats"), ask("Что смотреть в статистике?")],
      en: [sec("Open Stats", "stats"), ask("What to look at in Stats?")],
    },
  },
};

/** Подсказки, подходящие к состоянию, по важности. */
export function hintCandidates(f: ProactiveFacts): ProactiveHintId[] {
  const out: ProactiveHintId[] = [];
  if (!f.direction) out.push("direction");
  if (f.backings === 0) out.push("backings");
  else if (f.reels === 0) out.push("build");
  if (f.awaiting > 0) out.push("approve");
  if (f.socials === 0) out.push("socials");
  // Кодовые слова работают через подключённый Instagram - без соцсетей не предлагаем.
  else if (f.keywordBots === 0 && f.reels > 0) out.push("keywords");
  // В плане пусто, хотя ролики и соцсети есть (данных о плане нет - молчим).
  if (f.planned === 0 && f.reels > 0 && f.socials > 0 && f.awaiting === 0) out.push("plan");
  if ((f.published ?? 0) > 0) out.push("stats");
  return out;
}

/** Память подсказок одного человека (хранится в браузере). */
export type HintMemory = {
  /** Видимая сейчас подсказка и когда она впервые показана. */
  current: { id: ProactiveHintId; at: number } | null;
  /** Когда показали последнюю подсказку (для лимита «раз в сутки»). */
  lastShownAt: number;
  dismissed: ProactiveHintId[];
  done: ProactiveHintId[];
};

export const EMPTY_MEMORY: HintMemory = { current: null, lastShownAt: 0, dismissed: [], done: [] };

export const HINT_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Номер варианта формулировки: у каждой подсказки свой старт, дальше по одному в сутки. */
export function variantIndex(id: string, since: number, now: number, count: number): number {
  if (count <= 1) return 0;
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 997;
  const days = Math.max(0, Math.floor((now - since) / HINT_INTERVAL_MS));
  return (h + days) % count;
}

/**
 * Какую подсказку показать сейчас и как обновить память.
 * Видимая подсказка остаётся той же, пока её не выполнили или не скрыли (это не новое сообщение),
 * но её формулировка меняется раз в сутки.
 */
export function pickProactiveHint(
  facts: ProactiveFacts,
  memory: HintMemory,
  now: number,
  lang: Lang = "ru",
): { hint: ProactiveHint | null; memory: HintMemory } {
  const candidates = hintCandidates(facts);
  let mem: HintMemory = { ...memory, dismissed: [...memory.dismissed], done: [...memory.done] };
  let stateChanged = false;
  if (mem.current) {
    const cur = mem.current.id;
    if (mem.dismissed.includes(cur)) mem.current = null;
    else if (candidates.includes(cur))
      return { hint: toHint(cur, mem.current.at, now, lang), memory: mem };
    else {
      // Состояние изменилось: прошлая подсказка выполнена - больше её не повторяем.
      if (!mem.done.includes(cur)) mem.done.push(cur);
      mem.current = null;
      stateChanged = true;
    }
  }
  const next = candidates.find((id) => !mem.dismissed.includes(id) && !mem.done.includes(id));
  if (!next) return { hint: null, memory: mem };
  if (!stateChanged && mem.lastShownAt && now - mem.lastShownAt < HINT_INTERVAL_MS)
    return { hint: null, memory: mem };
  mem = { ...mem, current: { id: next, at: now }, lastShownAt: now };
  return { hint: toHint(next, now, now, lang), memory: mem };
}

/** «Не сейчас» или нажатие на чип: подсказка уходит и больше не возвращается. */
export function dismissHint(memory: HintMemory, id: ProactiveHintId): HintMemory {
  return {
    ...memory,
    current: memory.current?.id === id ? null : memory.current,
    dismissed: memory.dismissed.includes(id) ? memory.dismissed : [...memory.dismissed, id],
  };
}

function toHint(id: ProactiveHintId, since: number, now: number, lang: Lang): ProactiveHint {
  const spec = PROACTIVE_HINTS[id];
  const texts = spec.texts[lang];
  return {
    id,
    text: texts[variantIndex(id, since, now, texts.length)] ?? "",
    chips: spec.chips[lang],
  };
}

const DAY = HINT_INTERVAL_MS;

/** Приводим вопрос к виду для сравнения («Как собрать ролик?» = «как собрать ролик»). */
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Вращение списка на сегодняшний день: у человека каждый день чуть другой порядок. */
function rotate<T>(list: T[], now: number): T[] {
  if (list.length < 2) return list;
  const k = Math.floor(now / DAY) % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}

type Q = { ru: string; en: string };
const q = (ru: string, en: string): Q => ({ ru, en });

/** Вопросы под состояние: сначала самые уместные сейчас. */
function contextQuestions(f: ProactiveFacts): Q[] {
  const out: Q[] = [];
  if (!f.direction)
    out.push(q("Что такое ниша и зачем она?", "What is a niche and why do I need it?"));
  if (f.backings === 0)
    out.push(q("Какие видео подойдут для подложек?", "Which videos work as backings?"));
  else if (f.reels === 0) out.push(q("Как собрать первый ролик?", "How do I build my first reel?"));
  if (f.awaiting > 0)
    out.push(q("Как подтвердить готовые ролики?", "How do I approve ready reels?"));
  if (f.socials === 0) out.push(q("Как подключить Instagram?", "How do I connect Instagram?"));
  if (f.reels > 0) out.push(q("Когда выйдут мои ролики?", "When will my reels go out?"));
  if ((f.planned ?? 0) > 0) out.push(q("Что у меня стоит в плане?", "What's in my plan?"));
  if (f.socials > 0 && f.keywordBots === 0 && f.reels > 0)
    out.push(q("Как работают кодовые слова?", "How do code words work?"));
  return out;
}

/** Вопросы «для любопытства»: работают в любом состоянии. */
const GENERAL_QUESTIONS: Q[] = [
  q("С чего начать сегодня?", "Where should I start today?"),
  q("Как сделать, чтобы ролики цепляли?", "How do I make my reels hook people?"),
  q("Что такое сценарные ролики?", "What are scenario reels?"),
  q("Что ещё ты умеешь?", "What else can you do?"),
  q("Как работает автопилот публикации?", "How does publishing autopilot work?"),
];

/** Стартовые вопросы пустого чата: по состоянию аккаунта, с ротацией по дням. Без данных - null. */
export function starterQuestions(
  facts: ProactiveFacts | null,
  lang: Lang,
  now: number,
  limit = 4,
): string[] | null {
  if (!facts) return null;
  const ctx = contextQuestions(facts).slice(0, 3);
  const general = rotate(GENERAL_QUESTIONS, now);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of [...ctx, ...general]) {
    const text = item[lang];
    if (seen.has(norm(text))) continue;
    seen.add(norm(text));
    out.push(text);
    if (out.length >= limit) break;
  }
  return out;
}

/** Куда вести дальше после ответа помощника: самый уместный шаг по состоянию. */
function nextSectionChip(f: ProactiveFacts | null, lang: Lang): ProactiveChip {
  const L = lang === "en";
  if (f) {
    if (f.awaiting > 0)
      return sec(L ? "Check reels in the Workshop" : "Проверить ролики в Цехе", "studio");
    if (!f.direction) return sec(L ? "Set my niche" : "Заполнить нишу", "direction");
    if (f.socials === 0 && f.reels > 0)
      return sec(L ? "Connect socials" : "Подключить соцсети", "socials");
    if ((f.published ?? 0) > 0 && f.reels > 0)
      return sec(L ? "Open Stats" : "Открыть статистику", "stats");
  }
  return sec(L ? "Open the Workshop" : "Открыть Цех", "studio");
}

/**
 * Следующие шаги после ответа помощника: 2-3 чипа - один ведёт в раздел (по умолчанию в «Цех»),
 * остальные - вопросы, которые продолжают разговор. Уже заданные вопросы не повторяем.
 */
export function followUpChips(
  facts: ProactiveFacts | null,
  asked: string[],
  lang: Lang,
  now: number,
): ProactiveChip[] {
  const askedSet = new Set(asked.map(norm));
  const pool = [...(facts ? contextQuestions(facts) : []), ...rotate(GENERAL_QUESTIONS, now)];
  const chips: ProactiveChip[] = [nextSectionChip(facts, lang)];
  const seen = new Set<string>();
  for (const item of pool) {
    const text = item[lang];
    const key = norm(text);
    if (askedSet.has(key) || seen.has(key)) continue;
    seen.add(key);
    chips.push(ask(text));
    if (chips.length >= 3) break;
  }
  return chips;
}

/** Статус плашки «Цех»: коротко, по данным, которые кабинет уже знает. */
export type WorkshopStatus =
  | { kind: "building"; n: number }
  | { kind: "awaiting"; n: number }
  | { kind: "ready"; n: number }
  | { kind: "noBackings" }
  | { kind: "noReels" }
  | { kind: "idle" };

export function workshopStatus(facts: ProactiveFacts | null, inWork = 0): WorkshopStatus {
  if (inWork > 0) return { kind: "building", n: inWork };
  if (!facts) return { kind: "idle" };
  if (facts.awaiting > 0) return { kind: "awaiting", n: facts.awaiting };
  if (facts.reels > 0) return { kind: "ready", n: facts.reels };
  if (facts.backings === 0) return { kind: "noBackings" };
  return { kind: "noReels" };
}

const IDS = new Set<string>(Object.keys(PROACTIVE_HINTS));
const isId = (v: unknown): v is ProactiveHintId => typeof v === "string" && IDS.has(v);

export function hintStorageKey(userId: string): string {
  return `xreels:chat-hints:${userId}`;
}

/** Разбор памяти из localStorage: любое повреждение - пустая память. */
export function parseHintMemory(raw: string | null | undefined): HintMemory {
  if (!raw) return EMPTY_MEMORY;
  try {
    const v = JSON.parse(raw) as Partial<HintMemory> | null;
    if (!v || typeof v !== "object") return EMPTY_MEMORY;
    const cur =
      v.current && isId(v.current.id) && typeof v.current.at === "number"
        ? { id: v.current.id, at: v.current.at }
        : null;
    return {
      current: cur,
      lastShownAt: typeof v.lastShownAt === "number" ? v.lastShownAt : 0,
      dismissed: Array.isArray(v.dismissed) ? v.dismissed.filter(isId) : [],
      done: Array.isArray(v.done) ? v.done.filter(isId) : [],
    };
  } catch {
    return EMPTY_MEMORY;
  }
}

/** Короткое описание состояния для промпта помощника (без чисел роликов в обещаниях - только факты). */
export function describeStateRu(
  f: ProactiveFacts & { planned?: number; published?: number },
): string {
  return [
    `ниша ${f.direction ? "заполнена" : "не заполнена"}`,
    `подложек: ${f.backings}`,
    `готовых роликов: ${f.reels}`,
    `ждут, пока их поставят в план: ${f.awaiting}`,
    ...(typeof f.planned === "number" ? [`в плане: ${f.planned}`] : []),
    ...(typeof f.published === "number" ? [`вышло: ${f.published}`] : []),
    `подключённых соцсетей: ${f.socials}`,
    `ботов «Кодовые слова»: ${f.keywordBots}`,
  ].join(", ");
}
