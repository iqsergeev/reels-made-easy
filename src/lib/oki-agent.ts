/**
 * Агентный режим OKI («Оки, настрой всё»): общие для клиента и сервера типы, шаги, цены действий и тексты.
 * OKI сам ведёт человека по шагам: что делаем первым -> ниша -> разбор аккаунта -> генерации -> медиаплан.
 * Диалог живой (ответы пишет модель через вызовы инструментов, oki-agent.server.ts), а здесь - только чистая логика:
 * распознать фразу запуска, посчитать цену действия, собрать карточку подтверждения, почистить текст.
 * Всё, что тратит кредиты или запускает генерацию, идёт только через карточку «Да, запускай» / «Изменить».
 * Автопилот, публикацию и подключение соцсетей агент не включает никогда.
 */
import { CREDIT_COSTS } from "./credits";
import { sanitizeDashes } from "./hook-text";
import {
  videoPrice,
  VIDEO_STUDIO_DEFAULT_DURATION,
  VIDEO_STUDIO_DEFAULT_MODEL,
} from "./video-studio";

export type AgentStep = "start" | "content" | "niche" | "analysis" | "generate" | "plan" | "done";

/** Шаги, которые видит человек (полоска «Шаг N из 5»). */
export const AGENT_STEPS: readonly Exclude<AgentStep, "start" | "done">[] = [
  "content",
  "niche",
  "analysis",
  "generate",
  "plan",
];

export const AGENT_STEP_LABEL: Record<AgentStep, string> = {
  start: "Знакомство",
  content: "Что делаем",
  niche: "Ниша",
  analysis: "Разбор аккаунта",
  generate: "Генерации",
  plan: "Медиаплан",
  done: "Готово",
};

export function isAgentStep(v: unknown): v is AgentStep {
  return typeof v === "string" && v in AGENT_STEP_LABEL;
}

/** Номер шага для полоски (1-5); start - 1, done - 5. */
export function stepNumber(step: AgentStep): number {
  if (step === "start") return 1;
  if (step === "done") return AGENT_STEPS.length;
  return AGENT_STEPS.indexOf(step) + 1;
}

/** Что можно поставить в работу. */
export type ContentKind = "reels" | "carousel" | "image" | "ai_video";
export const CONTENT_KINDS: readonly ContentKind[] = ["reels", "carousel", "image", "ai_video"];
export const CONTENT_KIND_LABEL: Record<ContentKind, string> = {
  reels: "Видео с подложкой",
  carousel: "Карусель",
  image: "Картинка",
  ai_video: "Видео с нейросетями",
};

/** Действия, которые агент делает только после «Да, запускай». */
export type AgentActionKind = "analysis" | ContentKind | "mediaplan";
export const AGENT_ACTION_KINDS: readonly AgentActionKind[] = [
  "analysis",
  "reels",
  "carousel",
  "image",
  "ai_video",
  "mediaplan",
];

/**
 * Цена картинки в кредитах. В CREDIT_COSTS её пока нет: 17 - предложение владельцу (открытый вопрос в PR).
 * Держим здесь, чтобы карточка подтверждения не врала «бесплатно».
 */
export const AGENT_IMAGE_CREDITS = 17;

/** Сколько ходов агента (вызовов модели) в сутки на человека - защита от зацикливания. */
export const AGENT_DAILY_TURNS = 80;
/** Сколько сообщений разговора храним в сессии (для модели и ленты). */
export const AGENT_HISTORY_MAX = 60;
/** Максимум единиц в одной генерации от агента. */
export const AGENT_MAX_COUNT = 5;

export type AgentActionParams = {
  /** Сколько единиц (роликов, каруселей, картинок, видео). */
  count?: number;
  /** Тема или промпт - своими словами человека. */
  topic?: string;
  /** Для «Видео с нейросетями»: длительность, с. */
  duration?: number;
  /** Для медиаплана: id готовых роликов. */
  reelIds?: string[];
};

export function clampCount(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v < 1) return 1;
  return Math.min(AGENT_MAX_COUNT, v);
}

export function clampDuration(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v) || v <= 0) return VIDEO_STUDIO_DEFAULT_DURATION;
  return Math.min(15, Math.max(4, v));
}

/** Цена действия в кредитах (0 - бесплатно). Источник цен - CREDIT_COSTS (credits.ts). */
export function actionPrice(kind: AgentActionKind, p: AgentActionParams = {}): number {
  const count = clampCount(p.count ?? 1);
  switch (kind) {
    case "analysis":
      return CREDIT_COSTS.analysis;
    case "reels":
      return CREDIT_COSTS.video * count;
    case "carousel":
      return CREDIT_COSTS.carousel * count;
    case "image":
      return AGENT_IMAGE_CREDITS * count;
    case "ai_video":
      return (
        videoPrice({
          model: VIDEO_STUDIO_DEFAULT_MODEL,
          duration: clampDuration(p.duration),
          aspect: "9:16",
          quality: "720p",
          sound: true,
        }) * count
      );
    case "mediaplan":
      return 0;
  }
}

/** Карточка подтверждения: что запускаем, сколько стоит и хватает ли кредитов. */
export type AgentPending = {
  id: string;
  kind: AgentActionKind;
  title: string;
  details: string[];
  price: number;
  /** Остаток на момент предложения (null - не прочитался). */
  balance: number | null;
  /** Пакет кредитов подписки (для «Осталось M из P»). */
  allowance: number | null;
  /** Хватает ли кредитов (админ - всегда да). */
  enough: boolean;
  params: AgentActionParams;
  /**
   * Одноразовый ключ подтверждения, привязанный к этой карточке, действию, параметрам и цене.
   * «Да, запускай» принимается, только если ключ совпал; после использования карточка снимается.
   */
  token: string;
};

export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b > 1 && b < 5) return few;
  if (b === 1) return one;
  return many;
}

export function creditsWord(n: number): string {
  return plural(n, "кредит", "кредита", "кредитов");
}

/**
 * Явное сообщение перед любой генерацией (правило владельца): агент никогда не стартует генерацию сам.
 * «Сейчас будет генерация <что>, будет стоить N кредитов. Делаем?»
 */
export function confirmQuestion(
  kind: AgentActionKind,
  p: AgentActionParams,
  price: number,
): string {
  const count = clampCount(p.count ?? 1);
  let what: string;
  switch (kind) {
    case "analysis":
      what = "разбора аккаунта";
      break;
    case "reels":
      what = count === 1 ? "видео с подложкой" : `${count} видео с подложкой`;
      break;
    case "carousel":
      what =
        count === 1
          ? "карусели"
          : `${count} ${plural(count, "карусели", "каруселей", "каруселей")}`;
      break;
    case "image":
      what =
        count === 1 ? "картинки" : `${count} ${plural(count, "картинки", "картинок", "картинок")}`;
      break;
    case "ai_video":
      what = count === 1 ? "видео с нейросетями" : `${count} видео с нейросетями`;
      break;
    case "mediaplan":
      what = "медиаплана";
      break;
  }
  const cost = price > 0 ? `будет стоить ${fmt(price)} ${creditsWord(price)}` : "это бесплатно";
  return `Сейчас будет генерация ${what}, ${cost}. Делаем?`;
}

/** Заголовок и строки карточки подтверждения (тексты - на «ты», короткое тире). */
export function describeAction(
  kind: AgentActionKind,
  p: AgentActionParams,
): { title: string; details: string[] } {
  const count = clampCount(p.count ?? 1);
  const topic = (p.topic ?? "").trim().slice(0, 160);
  const about = topic ? [`Тема: ${topic}`] : [];
  switch (kind) {
    case "analysis":
      return {
        title: "Запустить разбор аккаунта",
        details: [
          "xReels разбирает твой инстаграм-аккаунт: последние ролики, аудиторию и подачу.",
          "Обновить разбор можно раз в сутки.",
        ],
      };
    case "reels":
      return {
        title: `Собрать ${count} видео с подложкой`,
        details: [
          ...about,
          "Хуки подберу под твою нишу, подложки возьму из загруженных тобой.",
          "Готовые ролики появятся в «Производстве».",
        ],
      };
    case "carousel":
      return {
        title: `Сделать ${count} ${plural(count, "карусель", "карусели", "каруселей")}`,
        details: [
          ...about,
          "Текст слайдов напишу под твою нишу, поправить можно в «Моём контенте».",
        ],
      };
    case "image":
      return {
        title: `Сгенерировать ${count} ${plural(count, "картинку", "картинки", "картинок")}`,
        details: [...about, "Картинки появятся в «Моём контенте»."],
      };
    case "ai_video":
      return {
        title: `Сгенерировать ${count} видео с нейросетями`,
        details: [
          ...about,
          `Длительность ${clampDuration(p.duration)} с, вертикальное 9:16.`,
          "Видео появится в «Моём контенте».",
        ],
      };
    case "mediaplan": {
      const n = p.reelIds?.length ?? 0;
      return {
        title: n
          ? `Поставить ${n} ${plural(n, "ролик", "ролика", "роликов")} в медиаплан`
          : "Поставить готовые ролики в медиаплан",
        details: [
          "Встанут на ближайшие свободные слоты. Сам я ничего не публикую - ролик выйдет только по твоей кнопке.",
        ],
      };
    }
  }
}

/**
 * Ключ подтверждения: зависит от id карточки, вида действия, всех параметров и цены.
 * Меняется действие, количество, тема или цена - ключ другой, старое подтверждение не подходит.
 */
export function confirmToken(
  id: string,
  kind: AgentActionKind,
  p: AgentActionParams,
  price: number,
): string {
  const src = JSON.stringify([
    id,
    kind,
    p.count ?? null,
    p.topic ?? null,
    p.duration ?? null,
    p.reelIds ?? null,
    price,
  ]);
  // Два независимых 32-битных хеша (FNV-1a) - ключ не для секретности, а для привязки к действию и цене.
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < src.length; i++) {
    const c = src.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x811c9dc5) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

export function buildPending(
  id: string,
  kind: AgentActionKind,
  params: AgentActionParams,
  account: { balance: number | null; allowance: number | null; admin: boolean },
): AgentPending {
  const clean: AgentActionParams = {
    ...(params.count !== undefined && kind !== "analysis" && kind !== "mediaplan"
      ? { count: clampCount(params.count) }
      : {}),
    ...(params.topic && kind !== "analysis" && kind !== "mediaplan"
      ? { topic: cleanAgentText(params.topic).slice(0, 600) }
      : {}),
    ...(kind === "ai_video" ? { duration: clampDuration(params.duration) } : {}),
    ...(kind === "mediaplan" && params.reelIds?.length
      ? { reelIds: params.reelIds.slice(0, 20) }
      : {}),
  };
  const price = actionPrice(kind, clean);
  const { title, details } = describeAction(kind, clean);
  const token = confirmToken(id, kind, clean, price);
  const enough =
    account.admin || price === 0 || account.balance === null || account.balance >= price;
  return {
    id,
    kind,
    title,
    details,
    price,
    balance: account.balance,
    allowance: account.allowance,
    enough,
    params: clean,
    token,
  };
}

export function fmt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

/** Строка цены под карточкой: «Стоит 50 кредитов · Осталось 2 450 из 2 500». */
export function priceLine(p: Pick<AgentPending, "price" | "balance" | "allowance">): string {
  const price = p.price > 0 ? `Стоит ${fmt(p.price)} ${creditsWord(p.price)}` : "Бесплатно";
  if (p.balance === null) return price;
  const left = p.allowance
    ? `Осталось ${fmt(p.balance)} из ${fmt(p.allowance)}`
    : `Осталось ${fmt(p.balance)}`;
  return `${price} · ${left}`;
}

export type AgentLinkSection =
  "socials" | "analysis" | "studio" | "content" | "mediaplan" | "subscription";
export const AGENT_LINK_SECTIONS: readonly AgentLinkSection[] = [
  "socials",
  "analysis",
  "studio",
  "content",
  "mediaplan",
  "subscription",
];
export const AGENT_LINK_LABEL: Record<AgentLinkSection, string> = {
  socials: "Подключи аккаунт",
  analysis: "Открыть разбор аккаунта",
  studio: "Открыть «Производство»",
  content: "Открыть «Мой контент»",
  mediaplan: "Открыть «Медиаплан»",
  subscription: "Открыть «Подписку»",
};

/** Сообщение в ленте агента. */
export type AgentMessage = {
  id: string;
  at: number;
  role: "oki" | "user";
  text: string;
  /** Быстрые ответы под вопросом OKI. */
  options?: string[];
  /** Карточка подтверждения действия. */
  pending?: AgentPending;
  /** Чем закончилось действие (после «Да, запускай» или «Изменить»). */
  result?: { ok: boolean; text: string };
  /** Кнопка перехода в раздел (подключение аккаунта, «Подписка», «Производство»...). */
  link?: { label: string; section: AgentLinkSection };
};

/** Что OKI узнал от человека по ходу настройки. */
export type AgentAnswers = {
  first?: ContentKind[];
  goal?: string;
  frequency?: string;
  notes?: string[];
};

export type AgentStatus = "active" | "paused" | "done";

export type AgentSession = {
  status: AgentStatus;
  step: AgentStep;
  answers: AgentAnswers;
  /** Короткий план, который OKI предложил и человек принял. */
  plan: string[];
  messages: AgentMessage[];
  /** Действие, которое ждёт «Да, запускай» (одно за раз). */
  pending: AgentPending | null;
  /** Что запущено агентом (id партий и генераций) - для статуса и медиаплана. */
  launched: { kind: AgentActionKind; ids: string[]; at: number }[];
  day: string;
  turnsToday: number;
  startedAt: number;
  updatedAt: number;
};

export function emptySession(now = Date.now(), day = ""): AgentSession {
  return {
    status: "active",
    step: "content",
    answers: {},
    plan: [],
    messages: [],
    pending: null,
    launched: [],
    day,
    turnsToday: 0,
    startedAt: now,
    updatedAt: now,
  };
}

/** Привести сохранённое в базе к сессии (битые поля - по умолчанию). */
export function parseSession(raw: unknown, now = Date.now()): AgentSession | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const status: AgentStatus =
    r["status"] === "paused" || r["status"] === "done" ? (r["status"] as AgentStatus) : "active";
  const step = isAgentStep(r["step"]) ? r["step"] : "start";
  const messages = Array.isArray(r["messages"])
    ? (r["messages"] as AgentMessage[]).filter(
        (m) => m && typeof m.text === "string" && (m.role === "oki" || m.role === "user"),
      )
    : [];
  const answers =
    r["answers"] && typeof r["answers"] === "object" ? (r["answers"] as AgentAnswers) : {};
  const plan = Array.isArray(r["plan"])
    ? (r["plan"] as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 10)
    : [];
  const pending =
    r["pending"] && typeof r["pending"] === "object" ? (r["pending"] as AgentPending) : null;
  const launched = Array.isArray(r["launched"])
    ? (r["launched"] as AgentSession["launched"]).slice(-20)
    : [];
  return {
    status,
    step,
    answers,
    plan,
    messages: messages.slice(-AGENT_HISTORY_MAX),
    pending,
    launched,
    day: typeof r["day"] === "string" ? (r["day"] as string) : "",
    turnsToday: Number(r["turnsToday"]) || 0,
    startedAt: Number(r["startedAt"]) || now,
    updatedAt: Number(r["updatedAt"]) || now,
  };
}

/** «Оки, настрой всё», «настрой всё за меня», «сделай всё за меня», «set everything up». */
const TRIGGER_RE =
  /(настро(й|йте|ить)\s+(мне\s+)?(вс[её]|кабинет))|(сделай\s+вс[её]\s+за\s+меня)|(веди\s+меня\s+по\s+шагам)|(set\s+(it\s+all|everything)\s+up)/i;

export function isAgentTrigger(text: string): boolean {
  const t = text.trim();
  if (!t || t.length > 200) return false;
  return TRIGGER_RE.test(t);
}

/** Человек просит остановиться: «стоп», «пауза», «хватит», «потом продолжим». */
export function isAgentStop(text: string): boolean {
  return /^(стоп|пауза|хватит|остановись|потом продолжим|давай потом|stop|pause)[.!\s]*$/i.test(
    text.trim(),
  );
}

const PROVIDER_RE =
  /\b(grok|xai|x\.ai|openai|chatgpt|gpt|claude|anthropic|gemini|seedance|kling|heygen|zernio|virale|viralia|chatplace|kie)\b/gi;

/**
 * Чистка текста OKI перед показом: короткое тире, без названий сторонних сервисов,
 * «подписка» вместо «тарифа», без «Цеха» и «продюсера».
 */
export function cleanAgentText(text: string): string {
  let t = sanitizeDashes(String(text ?? ""));
  t = t.replace(/[\u2014\u2013]/g, "-");
  t = t.replace(PROVIDER_RE, "xReels");
  t = t.replace(
    /(^|[^а-яё])([Тт])ариф(ы|а|ов|у|ом|ах|ам|е)?(?![а-яё])/g,
    (_m, pre: string, t0: string) => pre + (t0 === "Т" ? "Подписка" : "подписка"),
  );
  t = t.replace(/«?Цех(е|а|у|ом)?»?/g, "«Производство»");
  t = t.replace(/продюсер(ом|а|у|е)?/gi, "помощник");
  t = t.replace(/xReels(\s+xReels)+/g, "xReels");
  return t.trim();
}

/** Короткий итог шага для полоски. */
export function stepCaption(s: Pick<AgentSession, "step" | "status">): string {
  if (s.status === "done" || s.step === "done") return "Настройка готова";
  return `Шаг ${stepNumber(s.step)} из ${AGENT_STEPS.length}: ${AGENT_STEP_LABEL[s.step]}`;
}
