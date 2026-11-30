/**
 * Онбординг-чат: вопросы по одному, как в мессенджере.
 *
 * Кто ты → что продаёшь → кому → цель → ссылки (Telegram, Instagram, сайт) →
 * [один общий вопрос, если почти всё пропущено] → [пара вопросов, если ссылки не прочитались] →
 * [обращение «ты»/«вы», если ссылок нет] → направление («Похоже, твоё направление - …. Верно?») →
 * [выбор направления вручную] → заголовки, хуки и сценарии.
 *
 * Здесь только чистые функции: порядок шагов, ветвления, проверка сохранённого состояния,
 * разбор ссылок и запасное определение направления по ключевым словам.
 * Сервер - onboarding-chat.functions.ts, экран - components/cabinet/OnboardingChat.tsx.
 */
import {
  NICHES,
  NICHE_SUBTYPE_MAX,
  cleanSubtype,
  isNicheId,
  type NicheId,
} from "./cabinet-content";
import { sanitizeDashes } from "./hook-text";

export const ONB_STEPS = [
  "who",
  "what",
  "whom",
  "goal",
  "links",
  "combined",
  "topics",
  "tone",
  "direction",
  "direction_pick",
  "refine",
  "results",
  "focus",
  /** Экспресс: после направления - загрузить 1-3 подложки, только потом хуки. */
  "backings",
] as const;
export type OnbStep = (typeof ONB_STEPS)[number];

/** Шаги с текстовым ответом. */
export const ONB_TEXT_STEPS = [
  "who",
  "what",
  "whom",
  "goal",
  "combined",
  "topics",
  "focus",
] as const;
export type OnbTextStep = (typeof ONB_TEXT_STEPS)[number];

export const ONB_ANSWER_MAX = 300;
export const ONB_LINKS_MAX = 3;
export const ONB_LINK_MAX = 300;
/** «Уточнить»: длина одного уточнения и сколько последних храним. */
export const ONB_REFINE_MAX = 600;
export const ONB_REFINES_KEPT = 5;
/** Разборов ссылок и генераций в сутки на человека. */
export const ONB_AI_CALLS_PER_DAY = 15;

/** Короткое описание ролика (подпись к посту Instagram / TikTok). */
export const ONB_CAPTION_MAX = 700;

/** Бесплатный чат (без подписки) или полная распаковка у подписчика. */
export type OnbTier = "free" | "paid";

export type OnbLinkKind = "telegram" | "instagram" | "site";

export type OnbLink = { url: string; kind: OnbLinkKind; handle: string };

export type OnbLinkResult = OnbLink & {
  ok: boolean;
  /** Почему не прочитали: blocked - сайт не пускает без входа, empty - нет публичного текста, error - не открылся. */
  reason?: "blocked" | "empty" | "error" | "limit";
  /** Что удалось прочитать: название, число подписчиков, описание. Только факты со страницы. */
  title?: string;
  subscribers?: string;
};

export type OnbLinkSummary = {
  topic: string;
  tone: string;
  audience: string;
  /** 3-5 коротких пунктов: что сильное и что слабое в шапке и описании. */
  points: { kind: "plus" | "minus"; text: string }[];
};

export type OnbLinkReport = {
  results: OnbLinkResult[];
  /** null - читать было нечего или модель не ответила (тогда честно говорим об этом). */
  summary: OnbLinkSummary | null;
};

export type OnbDirection = {
  niche: NicheId;
  subtype: string;
  source: "ai" | "keywords" | "user";
  confirmed: boolean;
  /** Направление человеческими словами («фитнес для девушек после родов») - для текста в чате. */
  label?: string;
};

export const ONB_DIRECTION_LABEL_MAX = 80;

/** Экспресс: сколько подложек просим до хуков (от 1 до 3). */
export const ONB_BACKINGS_MAX = 3;

/** Понятное направление для текста: одна строка, короткое тире, без точки в конце. */
export function cleanDirectionLabel(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const v = raw
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?;:,]+$/, "")
    .slice(0, ONB_DIRECTION_LABEL_MAX)
    .trim();
  return v ? v.charAt(0).toLowerCase() + v.slice(1) : "";
}

export type OnbScript = {
  title: string;
  /** Первая фраза ролика. */
  hook: string;
  /** Текст речи целиком. {{…}} - то, что автор вписывает сам (свой опыт, цифры). */
  speech: string;
  /** План съёмки: начало, середина, финал. */
  shots: string[];
  /** Короткий текст на экране. */
  onScreen: string;
};

/** Заголовок или хук вместе с подписью к посту. */
export type OnbHook = {
  text: string;
  /** Описание ролика для Instagram Reels / TikTok; может быть пустым у старых записей. */
  caption: string;
};

export type OnbResults = {
  /** Заголовки на видео (как у «Роликов с заголовками»): их же берёт автопилот. */
  headlines: OnbHook[];
  /** Первые фразы для говорящего видео. */
  hooks: OnbHook[];
  /** Сценарии для съёмки. */
  scripts: OnbScript[];
  /** Что автору проверить перед публикацией (поля {{…}} и т.п.). */
  checks: string[];
  generatedAt: string;
};

export type OnbState = {
  v: 1;
  step: OnbStep;
  answers: Partial<Record<OnbTextStep, string>> & { tone?: "ty" | "vy" };
  skipped: OnbStep[];
  links: OnbLink[];
  linkReport: OnbLinkReport | null;
  direction: OnbDirection | null;
  results: OnbResults | null;
  /** Итог проверен: «Всё верно» на шаге «Уточнить». */
  refineDone: boolean;
  /** Уточнения человека к итогу (последние ONB_REFINES_KEPT). */
  refinements: string[];
  completedAt: string | null;
  /** Режим: сервер ставит по живой подписке, клиент не выбирает. */
  tier: OnbTier;
  /** Полная распаковка и полные тексты (заголовки, описания, сценарии) уже есть. */
  full: boolean;
  /** Когда бесплатному показали предложение полной распаковки после готовых роликов (один раз). */
  upsellAt?: string;
  /** Экспресс: подложки загружены, человек перешёл к хукам. */
  backingsAt?: string;
  /** Когда бесплатному после трёх готовых роликов предложили подписку ради полной распаковки (один раз). */
  upsellReelsAt?: string;
  /** Когда дан ответ на шаг (ISO): по нему разговор с помощником встаёт в ленту по времени (1.166). */
  answeredAt?: Partial<Record<OnbTextStep, string>>;
};

export const ONB_START: OnbState = {
  v: 1,
  step: "who",
  answers: {},
  skipped: [],
  links: [],
  linkReport: null,
  direction: null,
  results: null,
  refineDone: false,
  refinements: [],
  completedAt: null,
  tier: "paid",
  full: false,
};

const CORE: OnbTextStep[] = ["who", "what", "whom", "goal"];

function isStep(v: unknown): v is OnbStep {
  return typeof v === "string" && (ONB_STEPS as readonly string[]).includes(v);
}

/** Чистый текст ответа: одна строка без длинных тире, до ONB_ANSWER_MAX знаков. */
export function cleanAnswer(raw: unknown, max = ONB_ANSWER_MAX): string {
  if (typeof raw !== "string") return "";
  return sanitizeDashes(raw).replace(/\s+/g, " ").trim().slice(0, max);
}

function answered(state: OnbState, step: OnbStep): boolean {
  if (state.skipped.includes(step)) return true;
  switch (step) {
    case "links":
      return state.linkReport !== null || state.skipped.includes("links");
    case "tone":
      return Boolean(state.answers.tone);
    case "direction":
      return Boolean(state.direction?.confirmed) || state.skipped.includes("direction");
    case "direction_pick":
      return Boolean(state.direction?.confirmed);
    case "refine":
      return state.refineDone;
    case "results":
      return Boolean(state.completedAt);
    case "backings":
      // Старые экспресс-распаковки (до шага подложек) уже завершены - их не возвращаем назад.
      return Boolean(state.backingsAt || state.completedAt);
    default:
      return Boolean(state.answers[step as OnbTextStep]);
  }
}

/** Почти ничего не рассказал (пропустил 2+ из четырёх главных вопросов) - один общий вопрос. */
export function needsCombined(state: OnbState): boolean {
  return CORE.filter((s) => state.skipped.includes(s) || !state.answers[s]).length >= 2;
}

/** Ссылки дали, но ни одну не прочитали - спрашиваем пару вопросов вместо разбора. */
export function linksUnread(state: OnbState): boolean {
  const r = state.linkReport;
  return Boolean(r && r.results.length > 0 && !r.results.some((x) => x.ok));
}

/** Обращение спрашиваем, только если его не видно по разбору ссылок. */
export function needsTone(state: OnbState): boolean {
  return !state.linkReport?.summary?.tone;
}

/**
 * Порядок шагов для текущих ответов. «Выбор направления» - только если человек
 * сказал «Нет, другое» (направление не подтверждено и источник не он сам).
 */
export function onbPath(state: OnbState): OnbStep[] {
  if (state.tier === "free") return ["focus", "backings", "results"];
  const path: OnbStep[] = [];
  // Текст бесплатного шага «направление» закрывает «кто ты», чтобы не спрашивать одно и то же.
  if (state.answers.who || !state.answers.focus) path.push("who");
  path.push("what", "whom", "goal", "links");
  if (needsCombined(state)) path.push("combined");
  if (linksUnread(state)) path.push("topics");
  if (needsTone(state)) path.push("tone");
  path.push("direction");
  if (state.step === "direction_pick" || state.direction?.source === "user")
    path.push("direction_pick");
  path.push("refine");
  path.push("results");
  return path;
}

/** Первый шаг пути, на который ещё нет ответа. */
export function firstPending(state: OnbState): OnbStep {
  const path = onbPath(state);
  for (const step of path) {
    if (step === "direction_pick") continue;
    if (!answered(state, step)) return step;
  }
  return "results";
}

/**
 * Живая подписка задаёт режим. Клиент это поле не выбирает.
 * При переходе с бесплатного на платный чат ответы сохраняем и не начинаем с нуля.
 */
export function applyOnboardingTier(state: OnbState, paid: boolean): OnbState {
  const tier: OnbTier = paid ? "paid" : "free";
  const answers = { ...state.answers };
  if (paid && answers.focus && !answers.who) answers.who = answers.focus;
  const next: OnbState = { ...state, tier, answers };
  const path = onbPath(next);
  if (path.includes(next.step)) return next;
  return { ...next, step: firstPending(next) };
}

/** Шаг назад: предыдущий в пути (с первого - никуда). */
export function prevStep(state: OnbState): OnbStep | null {
  const path = onbPath(state);
  const i = path.indexOf(state.step);
  if (i <= 0) return null;
  const prev = path[i - 1]!;
  // С результатов назад - к направлению: выбор вручную открывается из него.
  return prev === "direction_pick" ? "direction" : prev;
}

/** Прогресс 0..1 для полоски сверху. */
export function onbProgress(state: OnbState): number {
  if (state.completedAt) return 1;
  const path = onbPath(state).filter((s) => s !== "direction_pick");
  const i = path.indexOf(state.step === "direction_pick" ? "direction" : state.step);
  return Math.max(0, Math.min(1, (i < 0 ? 0 : i) / Math.max(1, path.length - 1)));
}

/** Шаги, которые уже позади (для ленты сообщений), в порядке пути. */
export function onbHistory(state: OnbState): OnbStep[] {
  const path = onbPath(state);
  const i = path.indexOf(state.step);
  return (i < 0 ? path : path.slice(0, i)).filter((s) => answered(state, s) || s === "direction");
}

/** Ответ влияет на направление - старое определение и результаты сбрасываем. */
const RESETS_DIRECTION: OnbStep[] = ["who", "what", "whom", "combined", "topics", "links", "focus"];

export type OnbAction =
  | { type: "answer"; step: OnbTextStep; text: string; at?: string }
  | { type: "skip"; step: OnbStep }
  | { type: "tone"; tone: "ty" | "vy" }
  | { type: "links"; links: OnbLink[]; report: OnbLinkReport }
  | { type: "detected"; direction: Omit<OnbDirection, "confirmed"> }
  | { type: "confirm" }
  | { type: "change" }
  | { type: "pick"; niche: NicheId; subtype: string }
  | { type: "results"; results: OnbResults }
  /** Предложение полной распаковки показано: больше не повторяем. */
  | { type: "upsell_shown"; at: string }
  | { type: "upsell_reels_shown"; at: string }
  /** Уточнение разобрано: обновлённые ответы и направление (шаг «Уточнить» остаётся открытым). */
  | {
      type: "refined";
      text: string;
      answers: Partial<Record<"who" | "what" | "whom" | "goal", string>>;
      direction: { niche: NicheId; subtype: string } | null;
    }
  /** Просьба переписать хуки после итогов: профиль уточняем, шаг «Уточнить» не открываем. */
  | {
      type: "rewritten";
      answers: Partial<Record<"who" | "what" | "whom" | "goal", string>>;
      direction: { niche: NicheId; subtype: string } | null;
    }
  | { type: "refine_ok" }
  /** Из «Профиля»: снова открыть «Уточнить» у пройденного чата. */
  | { type: "reopen_refine" }
  | { type: "goto"; step: OnbStep }
  | { type: "complete"; at: string }
  | { type: "restart" }
  /** Подписчик продолжает бесплатный чат: расширенная распаковка с уже данных ответов. */
  | { type: "extend" }
  | { type: "mark_full"; full: boolean }
  /** Экспресс: подложки загружены (сервер проверил, что есть хотя бы одна) - показываем хуки. */
  | { type: "backings_done"; at: string };

/** Один ход чата. Состояние не мутируем. */
export function onbReduce(state: OnbState, action: OnbAction): OnbState {
  const next = (s: OnbState): OnbState => ({ ...s, step: firstPending(s) });
  const resetDirection = (s: OnbState, step: OnbStep): OnbState =>
    RESETS_DIRECTION.includes(step) && s.direction?.source !== "user"
      ? { ...s, direction: null, results: null, completedAt: null }
      : s;
  switch (action.type) {
    case "answer": {
      const text = cleanAnswer(action.text);
      if (!text) return state;
      const s: OnbState = {
        ...state,
        answers: { ...state.answers, [action.step]: text },
        skipped: state.skipped.filter((x) => x !== action.step),
        ...(action.at ? { answeredAt: { ...state.answeredAt, [action.step]: action.at } } : {}),
      };
      return next(resetDirection(s, action.step));
    }
    case "skip": {
      const answers = { ...state.answers };
      if ((ONB_TEXT_STEPS as readonly string[]).includes(action.step))
        delete answers[action.step as OnbTextStep];
      const s: OnbState = {
        ...state,
        answers,
        skipped: state.skipped.includes(action.step)
          ? state.skipped
          : [...state.skipped, action.step],
        ...(action.step === "links" ? { links: [], linkReport: null } : {}),
      };
      return next(resetDirection(s, action.step));
    }
    case "tone":
      return next({ ...state, answers: { ...state.answers, tone: action.tone } });
    case "links":
      return next(
        resetDirection(
          {
            ...state,
            links: action.links.slice(0, ONB_LINKS_MAX),
            linkReport: action.report,
            skipped: state.skipped.filter((x) => x !== "links"),
          },
          "links",
        ),
      );
    case "detected":
      return { ...state, direction: { ...action.direction, confirmed: false }, step: "direction" };
    case "confirm":
      if (!state.direction) return state;
      return next({
        ...state,
        direction: { ...state.direction, confirmed: true },
        results: null,
        refineDone: false,
      });
    case "change":
      return { ...state, step: "direction_pick" };
    case "pick": {
      const subtype = cleanSubtype(action.niche, action.subtype);
      return next({
        ...state,
        direction: { niche: action.niche, subtype, source: "user", confirmed: true },
        results: null,
        refineDone: false,
        completedAt: null,
      });
    }
    case "results":
      return {
        ...state,
        results: action.results,
        // Экспресс: хуки готовы, но показываем их после подложек.
        step: state.tier === "free" && !state.backingsAt && !state.completedAt ? "backings" : "results",
        full:
          state.tier === "paid" &&
          (action.results.headlines.length > 0 || action.results.scripts.length > 0),
      };
    case "mark_full":
      return { ...state, full: action.full };
    case "backings_done":
      if (state.tier !== "free" || state.backingsAt) return state;
      return next({ ...state, backingsAt: action.at });
    case "extend": {
      if (state.tier !== "paid") return state;
      const answers = { ...state.answers };
      if (answers.focus && !answers.who) answers.who = answers.focus;
      const s: OnbState = {
        ...state,
        answers,
        completedAt: null,
        refineDone: false,
        full: false,
      };
      return { ...s, step: firstPending(s) };
    }
    case "goto": {
      if (!onbPath(state).includes(action.step) && action.step !== "direction_pick") return state;
      // К направлению возвращаемся заново: определение показываем, подтверждение снимаем.
      if (action.step === "direction" && state.direction) {
        return {
          ...state,
          step: "direction",
          direction: { ...state.direction, confirmed: false },
          completedAt: null,
        };
      }
      return { ...state, step: action.step, completedAt: null };
    }
    case "refined": {
      const text = cleanAnswer(action.text, ONB_REFINE_MAX);
      if (!text) return state;
      const answers = { ...state.answers };
      const skipped = state.skipped.filter((x) => !(x in action.answers));
      for (const [k, v] of Object.entries(action.answers) as [
        keyof typeof action.answers,
        string,
      ][]) {
        const clean = cleanAnswer(v);
        if (clean) answers[k] = clean;
      }
      let direction = state.direction;
      if (action.direction) {
        const subtype = cleanSubtype(action.direction.niche, action.direction.subtype);
        // Источник не меняем: уточнение - не ручной выбор направления, в ленте оно идёт своими пузырями.
        direction = {
          niche: action.direction.niche,
          subtype,
          source: direction?.source ?? "ai",
          confirmed: true,
        };
      }
      return {
        ...state,
        answers,
        skipped,
        direction,
        refinements: [...state.refinements, text].slice(-ONB_REFINES_KEPT),
        refineDone: false,
        step: "refine",
      };
    }
    case "rewritten": {
      const answers = { ...state.answers };
      for (const [k, v] of Object.entries(action.answers) as [keyof typeof action.answers, string][]) {
        const clean = cleanAnswer(v);
        if (clean) answers[k] = clean;
      }
      let direction = state.direction;
      if (action.direction) {
        direction = {
          niche: action.direction.niche,
          subtype: cleanSubtype(action.direction.niche, action.direction.subtype),
          source: direction?.source ?? "ai",
          confirmed: true,
        };
      }
      return { ...state, answers, direction };
    }
    case "refine_ok":
      if (!state.direction?.confirmed) return state;
      return next({ ...state, refineDone: true });
    case "reopen_refine":
      if (!state.direction?.confirmed) return state;
      return { ...state, refineDone: false, step: "refine" };
    case "complete":
      return { ...state, completedAt: action.at, step: "results" };
    case "upsell_shown":
      return state.upsellAt ? state : { ...state, upsellAt: action.at };
    case "upsell_reels_shown":
      return state.upsellReelsAt ? state : { ...state, upsellReelsAt: action.at };
    case "restart": {
      const fresh = applyOnboardingTier({ ...ONB_START }, state.tier === "paid");
      // Предложения подписки показываем один раз на человека, даже после «пройти заново».
      return {
        ...fresh,
        ...(state.upsellAt ? { upsellAt: state.upsellAt } : {}),
        ...(state.upsellReelsAt ? { upsellReelsAt: state.upsellReelsAt } : {}),
      };
    }
  }
}

/** Объект из JSON с известными ключами (без индексной сигнатуры). */
export type Loose = Partial<
  Record<
    | "answeredAt"
    | "url"
    | "results"
    | "reason"
    | "ok"
    | "title"
    | "subscribers"
    | "summary"
    | "topic"
    | "tone"
    | "audience"
    | "points"
    | "kind"
    | "text"
    | "speech"
    | "hook"
    | "caption"
    | "headline"
    | "shots"
    | "onScreen"
    | "headlines"
    | "hooks"
    | "scripts"
    | "checks"
    | "generatedAt"
    | "answers"
    | "skipped"
    | "links"
    | "direction"
    | "niche"
    | "subtype"
    | "source"
    | "confirmed"
    | "step"
    | "completedAt"
    | "linkReport"
    | "refineDone"
    | "upsellAt"
    | "upsellReelsAt"
    | "refinements"
    | "who"
    | "what"
    | "whom"
    | "goal"
    | "combined"
    | "topics"
    | "focus"
    | "tier"
    | "full"
    | "label"
    | "backingsAt"
    | "items",
    unknown
  >
>;

// ---------- Проверка сохранённого состояния (jsonb из базы или тело запроса) ----------

function str(v: unknown, max: number): string {
  return typeof v === "string" ? cleanAnswer(v, max) : "";
}

function strList(v: unknown, maxItems: number, maxLen: number): string[] {
  return Array.isArray(v)
    ? v
        .map((x) => str(x, maxLen))
        .filter(Boolean)
        .slice(0, maxItems)
    : [];
}

function parseLink(v: unknown): OnbLink | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Loose;
  const parsed = parseLinks(typeof o.url === "string" ? o.url : "");
  return parsed[0] ?? null;
}

function parseReport(v: unknown): OnbLinkReport | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Loose;
  const results: OnbLinkResult[] = (Array.isArray(o.results) ? o.results : [])
    .slice(0, ONB_LINKS_MAX)
    .map((r) => {
      const link = parseLink(r);
      if (!link) return null;
      const x = r as Loose;
      const reason = ["blocked", "empty", "error", "limit"].includes(String(x.reason))
        ? (x.reason as OnbLinkResult["reason"])
        : undefined;
      const res: OnbLinkResult = { ...link, ok: x.ok === true };
      if (reason) res.reason = reason;
      const title = str(x.title, 120);
      if (title) res.title = title;
      const subs = str(x.subscribers, 40);
      if (subs) res.subscribers = subs;
      return res;
    })
    .filter((r): r is OnbLinkResult => r !== null);
  let summary: OnbLinkSummary | null = null;
  if (o.summary && typeof o.summary === "object") {
    const s = o.summary as Loose;
    const points = (Array.isArray(s.points) ? s.points : [])
      .map((p) => {
        const q = (p ?? {}) as Loose;
        const text = str(q.text, 200);
        return text
          ? { kind: q.kind === "minus" ? ("minus" as const) : ("plus" as const), text }
          : null;
      })
      .filter((p): p is { kind: "plus" | "minus"; text: string } => p !== null)
      .slice(0, 5);
    summary = {
      topic: str(s.topic, 200),
      tone: str(s.tone, 120),
      audience: str(s.audience, 200),
      points,
    };
  }
  return { results, summary };
}

const HASHTAG_RE = /#[\p{L}\p{N}_]+/gu;

/** В описании и призыве к зрителю только «ты»: «напиши», не «напишите». */
export function addressCaptionTy(text: string): string {
  // \b в JS не работает с кириллицей - границы задаём явно.
  return text
    .replace(/[Нн]апишите/g, (m) => (m.startsWith("Н") ? "Напиши" : "напиши"))
    .replace(/[Пп]одписывайтесь/g, (m) => (m.startsWith("П") ? "Подпишись" : "подпишись"))
    .replace(/[Пп]ро вас(?=$|[^\p{L}])/gu, (m) => (m.startsWith("П") ? "Про тебя" : "про тебя"))
    .replace(/(^|[^\p{L}])[Вв]аш(?:у|ей|его|ем|и)?(?=\s+случай)/gu, (m, lead: string) => {
      const word = lead ? m.slice(lead.length) : m;
      const lower = word.toLowerCase();
      const map: Record<string, string> = {
        ваш: "свой",
        вашу: "свою",
        вашей: "своей",
        вашего: "своего",
        вашем: "своём",
        ваши: "свои",
      };
      const next = map[lower] ?? "свой";
      const body = word.startsWith("В") ? next.slice(0, 1).toUpperCase() + next.slice(1) : next;
      return `${lead}${body}`;
    })
    .replace(/если хотите/gi, (m) => (m.startsWith("Е") ? "Если хочешь" : "если хочешь"));
}

/**
 * Подпись к ролику: короткие тире, без «партия», не больше пяти хэштегов,
 * они уходят в конец. Пустую строку не выдумываем.
 */
export function finalizeOnboardingCaption(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let text = addressCaptionTy(
    sanitizeDashes(raw)
      .replace(/\u00a0/g, " ")
      .replace(/\r\n/g, "\n")
      .replace(/парти[яиею]?/gi, " "),
  );
  text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  const tags: string[] = [];
  const seen = new Set<string>();
  const bodyLines: string[] = [];
  for (const line of text.split("\n")) {
    const found = line.match(HASHTAG_RE) ?? [];
    for (const tag of found) {
      const key = tag.toLowerCase();
      if (seen.has(key) || tags.length >= 5 || /парти/i.test(tag)) continue;
      seen.add(key);
      tags.push(tag);
    }
    const cleaned = line
      .replace(HASHTAG_RE, " ")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
    if (cleaned) bodyLines.push(cleaned);
    else if (bodyLines.length && bodyLines[bodyLines.length - 1] !== "") bodyLines.push("");
  }
  while (bodyLines.length && bodyLines[bodyLines.length - 1] === "") bodyLines.pop();
  const body = bodyLines.join("\n").trim();
  const out = [body, tags.join(" ")].filter(Boolean).join("\n\n").trim();
  return out.slice(0, ONB_CAPTION_MAX).trim();
}

/** Запасная подпись, если модель не написала свою. Без фактов и цифр, хук не повторяем. */
export function templateOnboardingCaption(goal: string, lang: "ru" | "en"): string {
  const g = goal.toLowerCase();
  const wantsFollow = /подпис|follow|subscribe/.test(g);
  const wantsDm = /директ|direct|сообщен|message/.test(g);
  if (lang === "en") {
    const cta = wantsFollow
      ? "Follow if this is useful."
      : wantsDm
        ? "Send a message if you want to talk it through."
        : "Comment if this is about you.";
    return finalizeOnboardingCaption(`${cta}\n\n#reels #tiktok`);
  }
  const cta = wantsFollow
    ? "Подпишись, если тема близка."
    : wantsDm
      ? "Напиши в директ, если хочешь разобрать свой случай."
      : "Если это про тебя - напиши в комментариях.";
  return finalizeOnboardingCaption(`${cta}\n\n#рилс #tiktok`);
}

function hookTextOf(v: unknown, max: number): string {
  if (typeof v === "string") return cleanAnswer(v, max).replace(/^["«]|["»]$/g, "");
  if (!v || typeof v !== "object") return "";
  const o = v as Loose;
  const raw = o.text ?? o.hook ?? o.headline;
  return typeof raw === "string" ? cleanAnswer(raw, max).replace(/^["«]|["»]$/g, "") : "";
}

function parseHookList(v: unknown, maxItems: number, textMax: number): OnbHook[] {
  if (!Array.isArray(v)) return [];
  const out: OnbHook[] = [];
  for (const item of v.slice(0, maxItems)) {
    const text = hookTextOf(item, textMax);
    if (!text) continue;
    const caption =
      item && typeof item === "object" ? finalizeOnboardingCaption((item as Loose).caption) : "";
    out.push({ text, caption });
  }
  return out;
}

export function parseScript(v: unknown): OnbScript | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Loose;
  const speech = typeof o.speech === "string" ? sanitizeDashes(o.speech).trim().slice(0, 2000) : "";
  const hook = str(o.hook, 200);
  if (!speech || !hook) return null;
  return {
    title: str(o.title, 120) || hook.slice(0, 60),
    hook,
    speech,
    shots: strList(o.shots, 5, 200),
    onScreen: str(o.onScreen, 120),
  };
}

function parseResults(v: unknown): OnbResults | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Loose;
  const headlines = parseHookList(o.headlines, 12, 140);
  const hooks = parseHookList(o.hooks, 12, 200);
  const scripts = (Array.isArray(o.scripts) ? o.scripts : [])
    .map(parseScript)
    .filter((s): s is OnbScript => s !== null)
    .slice(0, 4);
  if (!headlines.length && !hooks.length && !scripts.length) return null;
  return {
    headlines,
    hooks,
    scripts,
    checks: strList(o.checks, 5, 200),
    generatedAt: typeof o.generatedAt === "string" ? o.generatedAt.slice(0, 40) : "",
  };
}

/** Состояние из базы: всё лишнее и битое отбрасываем, шаг пересчитываем. */
export function parseOnboardingState(raw: unknown): OnbState {
  if (!raw || typeof raw !== "object") return { ...ONB_START };
  const o = raw as Loose;
  const a = (o.answers && typeof o.answers === "object" ? o.answers : {}) as Loose;
  const answers: OnbState["answers"] = {};
  for (const k of ONB_TEXT_STEPS) {
    const t = str(a[k], ONB_ANSWER_MAX);
    if (t) answers[k] = t;
  }
  if (a.tone === "ty" || a.tone === "vy") answers.tone = a.tone;
  const skipped = (Array.isArray(o.skipped) ? o.skipped : []).filter(isStep);
  const links = (Array.isArray(o.links) ? o.links : [])
    .map(parseLink)
    .filter((l): l is OnbLink => l !== null)
    .slice(0, ONB_LINKS_MAX);
  const results = parseResults(o.results);
  let direction: OnbDirection | null = null;
  if (o.direction && typeof o.direction === "object") {
    const d = o.direction as Loose;
    if (isNicheId(d.niche)) {
      direction = {
        niche: d.niche,
        subtype: cleanSubtype(d.niche, typeof d.subtype === "string" ? d.subtype : ""),
        source: d.source === "ai" || d.source === "user" ? d.source : "keywords",
        confirmed: d.confirmed === true,
      };
      const label = cleanDirectionLabel(d.label);
      if (label) direction.label = label;
    }
  }
  const state: OnbState = {
    v: 1,
    step: isStep(o.step) ? o.step : "who",
    answers,
    skipped: [...new Set(skipped)],
    links,
    linkReport: parseReport(o.linkReport),
    direction,
    results,
    refineDone: o.refineDone === true,
    refinements: strList(o.refinements, ONB_REFINES_KEPT, ONB_REFINE_MAX),
    completedAt:
      typeof o.completedAt === "string" && o.completedAt ? o.completedAt.slice(0, 40) : null,
    tier: o.tier === "free" ? "free" : "paid",
    full:
      o.full === true ||
      Boolean((results?.headlines.length ?? 0) > 0 || (results?.scripts.length ?? 0) > 0),
  };
  if (typeof o.upsellAt === "string" && o.upsellAt) state.upsellAt = o.upsellAt.slice(0, 40);
  if (typeof o.upsellReelsAt === "string" && o.upsellReelsAt)
    state.upsellReelsAt = o.upsellReelsAt.slice(0, 40);
  if (typeof o.backingsAt === "string" && o.backingsAt) state.backingsAt = o.backingsAt.slice(0, 40);
  if (o.answeredAt && typeof o.answeredAt === "object") {
    const at = o.answeredAt as Loose;
    const answeredAt: Partial<Record<OnbTextStep, string>> = {};
    for (const k of ONB_TEXT_STEPS) {
      const v = at[k];
      if (answers[k] && typeof v === "string" && v && Number.isFinite(Date.parse(v))) answeredAt[k] = v.slice(0, 40);
    }
    if (Object.keys(answeredAt).length) state.answeredAt = answeredAt;
  }
  // Шаг, до которого человек ещё не дошёл, не открываем: продолжаем с первого без ответа.
  const pending = firstPending(state);
  const path = onbPath(state);
  if (state.step === "direction_pick") return state;
  // Готовые итоги (после «Всё верно») не прячем: даже если тариф сменился и в пути появились новые шаги.
  if (state.step === "results" && state.completedAt && state.results && state.direction?.confirmed) return state;
  if (path.indexOf(state.step) < 0 || path.indexOf(state.step) > path.indexOf(pending))
    state.step = pending;
  return state;
}

// ---------- Ссылки ----------

const TG_NAME = /^[a-z][a-z0-9_]{3,31}$/i;
const IG_NAME = /^[a-z0-9._]{1,30}$/i;
const TG_RESERVED = new Set([
  "s",
  "joinchat",
  "share",
  "addstickers",
  "proxy",
  "socks",
  "c",
  "iv",
  "login",
  "setlanguage",
]);
const IG_RESERVED = new Set([
  "p",
  "reel",
  "reels",
  "explore",
  "stories",
  "accounts",
  "tv",
  "direct",
]);

/** Обычный публичный адрес сайта: только http(s), доменное имя, стандартный порт. */
export function publicSiteUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== "80" && url.port !== "443") return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".")) return null;
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  if (/(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(host)) return null;
  url.hash = "";
  const out = url.toString();
  return out.length > ONB_LINK_MAX ? null : out;
}

/**
 * Ссылки из сообщения: Telegram-канал (t.me/name или @name рядом со словом «телеграм»
 * не угадываем - только ссылка), Instagram (instagram.com/name) и любой публичный сайт.
 * Не больше трёх, без повторов. Закрытые инвайты Telegram (t.me/+…) не берём.
 */
export function parseLinks(text: string): OnbLink[] {
  const out: OnbLink[] = [];
  const seen = new Set<string>();
  for (const token of (text ?? "").split(/[\s,;]+/)) {
    const raw = token.replace(/^[<(«"']+|[>)»"'.!?]+$/g, "");
    if (!raw || !/[./]/.test(raw)) continue;
    const site = publicSiteUrl(raw);
    if (!site) continue;
    const url = new URL(site);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const parts = url.pathname.split("/").filter(Boolean);
    let link: OnbLink | null = null;
    if (host === "t.me" || host === "telegram.me") {
      const name = parts[0] === "s" ? parts[1] : parts[0];
      if (name && TG_NAME.test(name) && !TG_RESERVED.has(name.toLowerCase())) {
        link = { kind: "telegram", handle: name, url: `https://t.me/${name}` };
      } else continue;
    } else if (host === "instagram.com" || host === "instagr.am") {
      const name = parts[0];
      if (name && IG_NAME.test(name) && !IG_RESERVED.has(name.toLowerCase())) {
        link = { kind: "instagram", handle: name, url: `https://www.instagram.com/${name}/` };
      } else continue;
    } else {
      link = { kind: "site", handle: host, url: site };
    }
    const key = link.url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(link);
    if (out.length >= ONB_LINKS_MAX) break;
  }
  return out;
}

// ---------- Направление по ключевым словам (если модель не ответила) ----------

const REALTY = [
  "риелт",
  "риэлт",
  "недвиж",
  "квартир",
  "новостро",
  "ипотек",
  "аренд",
  "жилой комплекс",
  "застройщ",
  "брокер",
  "realtor",
  "real estate",
  "realty",
  "property",
  "mortgage",
];
const BROKER = ["брокер", "ипотечн", "broker", "mortgage"];
const MLM = [
  "млм",
  "mlm",
  "сетев",
  "нетворк",
  "network marketing",
  "дистрибьют",
  "структур",
  "партнёрск",
  "партнерск",
  "орифлейм",
  "oriflame",
  "амвэй",
  "amway",
  "фаберлик",
  "faberlic",
  "гербалайф",
  "herbalife",
  "сибирское здоровье",
  "гринвей",
  "greenway",
  "атоми",
  "atomy",
  "nl international",
];
const PSY = ["психолог", "психотерап", "терапевт", "гештальт", "psycholog", "therap"];
const TAROT = [
  "таро",
  "таролог",
  "расклад",
  "эзотер",
  "астролог",
  "нумеролог",
  "tarot",
  "astrolog",
];
const PERSONAL = [
  "личный блог",
  "лайфстайл",
  "lifestyle",
  "о жизни",
  "мамин блог",
  "блог о себе",
  "personal blog",
  "влог",
  "vlog",
];

function score(hay: string, words: string[]): number {
  return words.reduce((n, w) => (hay.includes(w) ? n + 1 : n), 0);
}

/** Направление и подтип по словам. Ничего не нашлось - «Личный блог / эксперт» без подтипа. */
export function guessDirection(text: string): { niche: NicheId; subtype: string } {
  const hay = ` ${(text ?? "").toLowerCase().replace(/ё/g, "е")} `;
  const realty = score(hay, REALTY);
  const mlm = score(hay, MLM);
  if (realty > 0 && realty >= mlm)
    return { niche: "realty", subtype: score(hay, BROKER) > 0 ? "broker" : "realtor" };
  if (mlm > 0) return { niche: "mlm", subtype: "" };
  if (score(hay, TAROT) > 0) return { niche: "blog", subtype: "tarot" };
  if (score(hay, PSY) > 0) return { niche: "blog", subtype: "psychologist" };
  if (score(hay, PERSONAL) > 0) return { niche: "blog", subtype: "personal" };
  return { niche: "blog", subtype: "" };
}

/** Всё, что человек рассказал, одной строкой: для модели и для запасного разбора. */
export function onbContextText(state: OnbState): string {
  const a = state.answers;
  const s = state.linkReport?.summary;
  return [
    a.who && `Кто: ${a.who}`,
    a.what && `Что продаёт: ${a.what}`,
    a.whom && `Кому: ${a.whom}`,
    a.goal && `Цель роликов: ${a.goal}`,
    a.combined && `О себе одним сообщением: ${a.combined}`,
    a.topics && `О чём пишет и снимает: ${a.topics}`,
    ...state.refinements.map((r) => `Уточнение автора: ${r}`),
    s?.topic && `Тематика по ссылкам: ${s.topic}`,
    s?.audience && `Аудитория по ссылкам: ${s.audience}`,
    ...(state.linkReport?.results ?? [])
      .filter((r) => r.ok && r.title)
      .map((r) => `Название (${r.kind}): ${r.title}`),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Подтипы направления для чипов: известные id. Свой текст - только там, где allowCustom. */
export function directionSubtypes(niche: NicheId): { ids: string[]; custom: boolean } {
  const n = NICHES.find((x) => x.id === niche)!;
  return { ids: n.subtypes.map((s) => s.id), custom: n.allowCustom };
}

export { NICHE_SUBTYPE_MAX };

/**
 * Бриф для профиля из ответов чата. Пропущенное заполняем рабочими предположениями
 * только там, где без них генерация станет пустой, и помечаем их в notes.
 * Опыт, клиентов и цифры не придумываем.
 */
export function onbBrief(state: OnbState): {
  about: string;
  product: string;
  audience: string;
  tone: "ty" | "vy";
  notes: string[];
  goal: string;
} {
  const a = state.answers;
  const s = state.linkReport?.summary;
  const about = [a.who, a.combined, a.topics].filter(Boolean).join(". ").slice(0, 600);
  const product = (a.what || "").slice(0, 200);
  const audience = (a.whom || s?.audience || "").slice(0, 200);
  const tone: "ty" | "vy" =
    a.tone ?? (/(^|\s)(на\s*«?вы|вы,|вас|вам)\b/i.test(s?.tone ?? "") ? "vy" : "ty");
  const goal = a.goal || "";
  const notes = [
    goal && `Цель роликов: ${goal}`.slice(0, 300),
    s?.topic && `Тематика по ссылкам: ${s.topic}`.slice(0, 300),
    s?.tone && `Тон по ссылкам: ${s.tone}`.slice(0, 300),
    ...(s?.points ?? [])
      .filter((p) => p.kind === "plus")
      .slice(0, 2)
      .map((p) => `Сильное в профиле: ${p.text}`.slice(0, 300)),
  ].filter((x): x is string => Boolean(x));
  return { about, product, audience, tone, notes: notes.slice(0, 5), goal };
}

/** Рабочие предположения, которые чат взял вместо пропущенных ответов (показываем человеку). */
export function onbAssumptions(state: OnbState): string[] {
  const a = state.answers;
  const out: string[] = [];
  if (!a.what) out.push("what");
  if (!a.whom && !state.linkReport?.summary?.audience) out.push("whom");
  if (!a.goal) out.push("goal");
  return out;
}

/** Итог для шага «Уточнить»: что чат понял о человеке. Пустые поля не показываем. */
export function onbVerdict(state: OnbState): {
  who: string;
  what: string;
  whom: string;
  goal: string;
} {
  const a = state.answers;
  const s = state.linkReport?.summary;
  return {
    who: a.who || a.combined || a.topics || s?.topic || "",
    what: a.what || "",
    whom: a.whom || s?.audience || "",
    goal: a.goal || "",
  };
}
