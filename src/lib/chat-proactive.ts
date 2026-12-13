/**
 * Проактивные подсказки в «Чате»: помощник сам предлагает следующий шаг по состоянию аккаунта.
 * Чистая логика без React и сервера: выбор подсказки, частота показа и память (localStorage).
 *
 * Правила (не навязываемся):
 * - одновременно видна одна подсказка;
 * - новая подсказка появляется, только когда прошлая выполнена (состояние изменилось)
 *   или с прошлого показа прошли сутки;
 * - скрытую («Не сейчас») или выполненную подсказку больше никогда не показываем.
 *
 * Предлагаем только то, что реально есть в кабинете: «Трендовые ролики» и нарезка видео
 * сейчас скрыты флагами (features.ts), поэтому их здесь нет.
 */
import type { ChatSectionId } from "./cabinet-chat-links";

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
};

export type ProactiveHintId =
  "direction" | "backings" | "build" | "approve" | "socials" | "keywords";

export type ProactiveChip =
  | { kind: "section"; label: string; section: ChatSectionId }
  | { kind: "ask"; label: string; question: string };

export type ProactiveHint = {
  id: ProactiveHintId;
  text: string;
  chips: ProactiveChip[];
};

/** Тексты подсказок: на «ты», короткое тире, без обещаний числа роликов. */
export const PROACTIVE_HINTS: Record<ProactiveHintId, Omit<ProactiveHint, "id">> = {
  direction: {
    text: "Давай начнём с памяти - можно быстро, за ~5 минут, или подробно. Сначала память, потом подложки в «Производстве» - так ролики получаются под тебя. Пройдём?",
    chips: [
      { kind: "section", label: "Заполнить память", section: "unpack" },
      { kind: "ask", label: "Зачем нужна память?", question: "Зачем нужна память?" },
    ],
  },
  backings: {
    text: "Чтобы собрать ролики, нужны подложки - короткие видео из галереи, где ты в кадре. Загрузим их в «Производстве»?",
    chips: [
      { kind: "section", label: "Загрузить подложки", section: "studio" },
      {
        kind: "ask",
        label: "Какие видео подойдут?",
        question: "Какие видео подойдут для подложек?",
      },
    ],
  },
  build: {
    text: "Подложки уже есть - давай соберём ролики в «Производстве». Можно обычные с хуком или сценарные с историей.",
    chips: [
      { kind: "section", label: "Собрать ролики в «Производстве»", section: "studio" },
      {
        kind: "ask",
        label: "Что такое сценарные ролики?",
        question: "Что такое сценарные ролики?",
      },
    ],
  },
  approve: {
    text: "В «Производстве» есть ролики, которые ждут проверки - посмотри их, поправь описание и нажми «Подтвердить»: они уйдут в «Мой контент». Выложить их можно потом в «Медиаплане».",
    chips: [
      { kind: "section", label: "Подтвердить в «Производстве»", section: "studio" },
      {
        kind: "ask",
        label: "Как подтвердить ролик?",
        question: "Как подтвердить готовый ролик в «Производстве»?",
      },
    ],
  },
  socials: {
    text: "Подключи Instagram или TikTok - тогда ролики будут выходить сами по графику в «Медиаплане».",
    chips: [
      { kind: "section", label: "Подключить соцсети", section: "socials" },
      { kind: "ask", label: "Зачем подключать?", question: "Зачем подключать соцсети?" },
    ],
  },
  keywords: {
    text: "Хочешь настроить кодовые слова? Человек пишет слово в комментарии - и сразу получает от тебя сообщение со ссылкой.",
    chips: [
      { kind: "section", label: "Настроить кодовые слова", section: "keywords" },
      {
        kind: "ask",
        label: "Как работают кодовые слова?",
        question: "Как работают кодовые слова?",
      },
    ],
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

/**
 * Какую подсказку показать сейчас и как обновить память.
 * Видимая подсказка остаётся той же, пока её не выполнили или не скрыли (это не новое сообщение).
 */
export function pickProactiveHint(
  facts: ProactiveFacts,
  memory: HintMemory,
  now: number,
): { hint: ProactiveHint | null; memory: HintMemory } {
  const candidates = hintCandidates(facts);
  let mem: HintMemory = { ...memory, dismissed: [...memory.dismissed], done: [...memory.done] };
  let stateChanged = false;
  if (mem.current) {
    const cur = mem.current.id;
    if (mem.dismissed.includes(cur)) mem.current = null;
    else if (candidates.includes(cur)) return { hint: toHint(cur), memory: mem };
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
  return { hint: toHint(next), memory: mem };
}

/** «Не сейчас» или нажатие на чип: подсказка уходит и больше не возвращается. */
export function dismissHint(memory: HintMemory, id: ProactiveHintId): HintMemory {
  return {
    ...memory,
    current: memory.current?.id === id ? null : memory.current,
    dismissed: memory.dismissed.includes(id) ? memory.dismissed : [...memory.dismissed, id],
  };
}

function toHint(id: ProactiveHintId): ProactiveHint {
  return { id, ...PROACTIVE_HINTS[id] };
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
