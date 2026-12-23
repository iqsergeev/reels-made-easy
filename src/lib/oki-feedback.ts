/**
 * Постоянная обратная связь через OKI (1.238). Идея Димы: у разработчика всё понятно, а человеку, который
 * «вообще ничего не понимает», - нет; поэтому OKI сам, не часто и мягко, спрашивает, что улучшить.
 * Здесь чистые функции и тексты: когда спрашивать, что спрашивать, как свести ответы в отчёт и CSV.
 * Сервер - oki-feedback.server.ts, карточка - OkiFeedbackCard.tsx, страница владельца - FeedbackAdmin.tsx.
 */

/** Откуда спросили: после распаковки, после сценариев, после готового ролика, в «Чате». */
export const FEEDBACK_POINTS = ["unpack", "scenarios", "reel", "chat"] as const;
export type FeedbackPoint = (typeof FEEDBACK_POINTS)[number];

/** Разделы, по которым раскладываем ответы. */
export const FEEDBACK_SECTIONS = [
  "studio",
  "library",
  "chat",
  "unpack",
  "niche",
  "socials",
  "stats",
  "subscription",
  "referral",
  "keywords",
  "autopilot",
  "publishing",
  "account",
  "other",
] as const;
export type FeedbackSection = (typeof FEEDBACK_SECTIONS)[number];

export const SECTION_LABEL_RU: Record<FeedbackSection, string> = {
  studio: "создание роликов",
  library: "Мой контент",
  chat: "Чат",
  unpack: "База знаний о тебе",
  niche: "Ниша",
  socials: "Социальные сети",
  stats: "Статистика",
  subscription: "Подписка и оплата",
  referral: "Пригласить друга",
  keywords: "Кодовые слова",
  autopilot: "Автопилот",
  publishing: "Публикация",
  account: "Вход и аккаунт",
  other: "Другое",
};

export const SECTION_LABEL_EN: Record<FeedbackSection, string> = {
  studio: "Production",
  library: "My content",
  chat: "Chat",
  unpack: "Knowledge base about you",
  niche: "Niche",
  socials: "Social networks",
  stats: "Stats",
  subscription: "Plan and payment",
  referral: "Invite a friend",
  keywords: "Code words",
  autopilot: "Autopilot",
  publishing: "Publishing",
  account: "Sign-in and account",
  other: "Other",
};

export const FEEDBACK_KINDS = ["wish", "problem", "praise", "question", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const KIND_LABEL_RU: Record<FeedbackKind, string> = {
  wish: "Пожелание",
  problem: "Проблема",
  praise: "Похвала",
  question: "Вопрос",
  other: "Другое",
};

export function isFeedbackSection(v: unknown): v is FeedbackSection {
  return typeof v === "string" && (FEEDBACK_SECTIONS as readonly string[]).includes(v);
}
export function isFeedbackPoint(v: unknown): v is FeedbackPoint {
  return typeof v === "string" && (FEEDBACK_POINTS as readonly string[]).includes(v);
}

/** Экран кабинета -> раздел для обратной связи. null - экран не про раздел (чат, настройки, онбординг). */
export function sectionForScreen(screen: string): FeedbackSection | null {
  switch (screen) {
    case "start":
    case "hooks":
    case "queued":
    case "magic":
    case "done":
    case "memes":
      return "studio";
    case "calendar":
      return "library";
    case "niche":
      return "niche";
    case "keywords":
      return "keywords";
    case "socials":
      return "socials";
    case "stats":
      return "stats";
    case "subscription":
      return "subscription";
    case "referral":
      return "referral";
    case "unpack":
      return "unpack";
    default:
      return null;
  }
}

// ───────────────────────── Когда спрашивать ─────────────────────────

/** Не чаще раза в несколько дней на человека. */
export const FEEDBACK_INTERVAL_DAYS = 5;
export const FEEDBACK_INTERVAL_MS = FEEDBACK_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
/** После «Не сейчас» - пауза. */
export const FEEDBACK_SNOOZE_DAYS = 14;
export const FEEDBACK_SNOOZE_MS = FEEDBACK_SNOOZE_DAYS * 24 * 60 * 60 * 1000;
/** Не больше стольких ответов от одного человека в сутки (защита от спама и лишних расходов). */
export const FEEDBACK_DAILY_CAP = 20;
/** Вопрос про раздел - только если человек был в нём не позже этого времени назад. */
export const LAST_SECTION_FRESH_MS = 20 * 60 * 1000;

export type FeedbackState = {
  lastAskedAt: string | null;
  snoozedUntil: string | null;
  optedOut: boolean;
};

export const EMPTY_FEEDBACK_STATE: FeedbackState = {
  lastAskedAt: null,
  snoozedUntil: null,
  optedOut: false,
};

/**
 * Можно ли сейчас спросить. hasResult - человек уже получил первый результат (подтверждённый профиль,
 * сценарии или готовый ролик): до этого не спрашиваем вообще.
 */
export function canAskFeedback(state: FeedbackState, hasResult: boolean, now: number): boolean {
  if (!hasResult || state.optedOut) return false;
  const snoozed = state.snoozedUntil ? Date.parse(state.snoozedUntil) : NaN;
  if (Number.isFinite(snoozed) && now < snoozed) return false;
  const last = state.lastAskedAt ? Date.parse(state.lastAskedAt) : NaN;
  if (Number.isFinite(last) && now - last < FEEDBACK_INTERVAL_MS) return false;
  return true;
}

// ───────────────────────── Что спрашивать ─────────────────────────

export type FeedbackChip = { label: string; rating: number };
export type FeedbackQuestion = {
  text: string;
  chips: FeedbackChip[];
  /** Подсказка в поле «своими словами». */
  placeholder: string;
  /** Что написать после быстрой кнопки: пара слов, что именно. */
  detailsPrompt: string;
  thanks: string;
  /** Раздел, о котором спросили. */
  section: FeedbackSection;
  context: string;
};

type Lang = "ru" | "en";

const T = {
  ru: {
    own: "Написать своё",
    send: "Отправить",
    later: "Не сейчас",
    never: "Больше не спрашивай",
    done: "Готово",
    placeholder: "Что бы ты улучшил? Можно голосом",
    placeholderSection: "Что там было неудобно? Можно голосом",
    detailsNeg: "Спасибо! Расскажи в двух словах, что именно - я передам команде. Можно голосом.",
    detailsPos: "Спасибо, рад слышать! Если есть мысль, что сделать ещё удобнее, напиши.",
    thanks: "Спасибо, передал команде xReels. Это правда помогает.",
    snoozed: "Хорошо, не буду отвлекать.",
    never_ok: "Понял, больше не спрашиваю.",
    ariaGroup: "Быстрые ответы",
  },
  en: {
    own: "Write my own",
    send: "Send",
    later: "Not now",
    never: "Don't ask again",
    done: "Done",
    placeholder: "What would you improve? You can use voice",
    placeholderSection: "What was awkward there? You can use voice",
    detailsNeg:
      "Thanks! Tell me in a few words what exactly - I'll pass it to the team. Voice works too.",
    detailsPos:
      "Thanks, glad to hear it! If you have an idea to make it even easier, write it here.",
    thanks: "Thanks, I passed it to the xReels team. It really helps.",
    snoozed: "Okay, I won't bother you.",
    never_ok: "Got it, I won't ask again.",
    ariaGroup: "Quick answers",
  },
} as const;

export function feedbackUi(lang: Lang) {
  return T[lang];
}

const POINT_RU: Record<
  FeedbackPoint,
  { q: string; chips: FeedbackChip[]; section: FeedbackSection }
> = {
  unpack: {
    q: "Ты заполнил базу знаний о тебе. Что в ней было непонятно или неудобно?",
    chips: [
      { label: "Всё было понятно", rating: 5 },
      { label: "Вопросов многовато", rating: 2 },
      { label: "Не всё понятно", rating: 2 },
    ],
    section: "unpack",
  },
  scenarios: {
    q: "Ты посмотрел сценарии. Что в них поменять, чтобы было удобнее и точнее?",
    chips: [
      { label: "Годные, беру", rating: 5 },
      { label: "Можно лучше", rating: 3 },
      { label: "Не про меня", rating: 1 },
    ],
    section: "unpack",
  },
  reel: {
    q: "У тебя готов ролик. Что в этом пути было непонятно или неудобно?",
    chips: [
      { label: "Всё просто", rating: 5 },
      { label: "Долго ждать", rating: 2 },
      { label: "Запутался", rating: 2 },
    ],
    section: "studio",
  },
  chat: {
    q: "Хочу сделать xReels удобнее для тебя. Что бы ты улучшил?",
    chips: [
      { label: "Всё устраивает", rating: 5 },
      { label: "Что-то непонятно", rating: 2 },
      { label: "Не хватает функции", rating: 3 },
      { label: "Работает медленно", rating: 2 },
    ],
    section: "chat",
  },
};

const POINT_EN: Record<FeedbackPoint, { q: string; chips: FeedbackChip[] }> = {
  unpack: {
    q: "You finished the knowledge base about you. What was unclear or awkward in it?",
    chips: [
      { label: "All clear", rating: 5 },
      { label: "Too many questions", rating: 2 },
      { label: "Something was unclear", rating: 2 },
    ],
  },
  scenarios: {
    q: "You looked at the scripts. What would you change to make them easier and more accurate?",
    chips: [
      { label: "Good, I'll use them", rating: 5 },
      { label: "Could be better", rating: 3 },
      { label: "Not for me", rating: 1 },
    ],
  },
  reel: {
    q: "Your reel is ready. What was unclear or awkward along the way?",
    chips: [
      { label: "It was simple", rating: 5 },
      { label: "Long wait", rating: 2 },
      { label: "Got confused", rating: 2 },
    ],
  },
  chat: {
    q: "I want to make xReels easier for you. What would you improve?",
    chips: [
      { label: "All good", rating: 5 },
      { label: "Something is unclear", rating: 2 },
      { label: "A feature is missing", rating: 3 },
      { label: "Too slow", rating: 2 },
    ],
  },
};

/** Вопрос по точке; в «Чате» - точечный по разделу, где человек только что был (section). */
export function feedbackQuestion(
  point: FeedbackPoint,
  lang: Lang,
  section?: FeedbackSection | null,
): FeedbackQuestion {
  const ui = T[lang];
  if (point === "chat" && section && section !== "chat") {
    const label = (lang === "en" ? SECTION_LABEL_EN : SECTION_LABEL_RU)[section];
    return {
      text:
        lang === "en"
          ? `You were just in “${label}”. Was everything clear there?`
          : `Ты только что был в разделе «${label}». Всё ли там было понятно?`,
      chips:
        lang === "en"
          ? [
              { label: "All clear", rating: 5 },
              { label: "Got confused", rating: 2 },
              { label: "A feature is missing", rating: 3 },
            ]
          : [
              { label: "Всё понятно", rating: 5 },
              { label: "Запутался", rating: 2 },
              { label: "Не хватает функции", rating: 3 },
            ],
      placeholder: ui.placeholderSection,
      detailsPrompt: ui.detailsNeg,
      thanks: ui.thanks,
      section,
      context: `Раздел «${SECTION_LABEL_RU[section]}»`,
    };
  }
  const base = lang === "en" ? POINT_EN[point] : POINT_RU[point];
  const ru = POINT_RU[point];
  return {
    text: base.q,
    chips: base.chips,
    placeholder: ui.placeholder,
    detailsPrompt: ui.detailsNeg,
    thanks: ui.thanks,
    section: ru.section,
    context: POINT_CONTEXT_RU[point],
  };
}

const POINT_CONTEXT_RU: Record<FeedbackPoint, string> = {
  unpack: "После базы знаний о тебе",
  scenarios: "После 5 сценариев",
  reel: "После готового ролика",
  chat: "В «Чате»",
};

/** Текст после быстрой кнопки: положительная оценка - мягко, остальное - «что именно?». */
export function detailsPromptFor(rating: number, lang: Lang): string {
  return rating >= 4 ? T[lang].detailsPos : T[lang].detailsNeg;
}

// ───────────────────────── Очистка ввода ─────────────────────────

export const FEEDBACK_TEXT_MAX = 1000;

/** Короткое тире, без управляющих символов и лишних пробелов. */
export function cleanFeedbackText(raw: unknown, max = FEEDBACK_TEXT_MAX): string {
  if (typeof raw !== "string") return "";
  return (
    raw
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .replace(/[\u2012-\u2015\u2212]/g, "-")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, max)
  );
}

// ───────────────────────── Разбор ответа ИИ ─────────────────────────

export type RawClassification = {
  section?: unknown;
  kind?: unknown;
  cluster_id?: unknown;
  title?: unknown;
};

export type ExistingCluster = { id: string; section: string; title: string };

export type Classification = {
  section: FeedbackSection;
  kind: FeedbackKind;
  /** Существующий кластер или null - тогда создаём по title. */
  clusterId: string | null;
  title: string;
};

/**
 * Проверяет ответ ИИ: раздел из списка, кластер - только из переданных (и тогда раздел берём у кластера),
 * иначе новый кластер с коротким названием. Названия без длинного тире.
 */
export function parseClassification(
  raw: RawClassification | null | undefined,
  clusters: ExistingCluster[],
  fallbackSection: FeedbackSection,
): Classification | null {
  if (!raw) return null;
  let section: FeedbackSection = isFeedbackSection(raw.section) ? raw.section : fallbackSection;
  const kind: FeedbackKind = (FEEDBACK_KINDS as readonly unknown[]).includes(raw.kind)
    ? (raw.kind as FeedbackKind)
    : "other";
  const id = typeof raw.cluster_id === "string" ? raw.cluster_id.trim() : "";
  const found = id ? clusters.find((c) => c.id === id) : undefined;
  if (found) {
    if (isFeedbackSection(found.section)) section = found.section;
    return { section, kind, clusterId: found.id, title: found.title };
  }
  const title = cleanFeedbackText(raw.title, 80).replace(/[.!?\s]+$/, "");
  if (title.length < 3) return null;
  return { section, kind, clusterId: null, title: title[0]!.toUpperCase() + title.slice(1) };
}

// ───────────────────────── Отчёт для владельца ─────────────────────────

export type ReportRow = {
  id: string;
  /** Номер человека в этом отчёте (без id и почты). */
  person: number;
  section: string;
  point: string;
  context: string;
  text: string;
  rating: number | null;
  choice: string | null;
  kind: string | null;
  clusterId: string | null;
  createdAt: string;
};
export type ReportCluster = { id: string; section: string; title: string };

export type ReportQuote = { text: string; at: string; rating: number | null };
export type ReportClusterStat = {
  id: string;
  title: string;
  count: number;
  people: number;
  avgRating: number | null;
  quotes: ReportQuote[];
};
export type ReportSection = {
  id: string;
  label: string;
  count: number;
  avgRating: number | null;
  clusters: ReportClusterStat[];
};
export type FeedbackReport = {
  total: number;
  people: number;
  avgRating: number | null;
  sections: ReportSection[];
  /** Самое частое по всем разделам. */
  top: (ReportClusterStat & { section: string; sectionLabel: string })[];
};

/** Кластер для ответов, у которых нет ни кластера, ни текста (только быстрая кнопка). */
export const RATING_ONLY_ID = "_rating_only";
export const PENDING_ID = "_pending";
const QUOTES_PER_CLUSTER = 5;

function avg(nums: number[]): number | null {
  return nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null;
}

export function sectionLabel(id: string): string {
  return isFeedbackSection(id) ? SECTION_LABEL_RU[id] : SECTION_LABEL_RU.other;
}

/** Сводит ответы по разделам и кластерам, по убыванию числа упоминаний. */
export function buildFeedbackReport(rows: ReportRow[], clusters: ReportCluster[]): FeedbackReport {
  const byCluster = new Map(clusters.map((c) => [c.id, c]));
  type Acc = { id: string; title: string; rows: ReportRow[] };
  const sections = new Map<string, Map<string, Acc>>();
  for (const r of rows) {
    const cl = r.clusterId ? byCluster.get(r.clusterId) : undefined;
    const section = cl?.section ?? (isFeedbackSection(r.section) ? r.section : "other");
    let key: string;
    let title: string;
    if (cl) {
      key = cl.id;
      title = cl.title;
    } else if (r.text) {
      key = PENDING_ID;
      title = "Ещё не разобрано";
    } else {
      key = RATING_ONLY_ID;
      title = "Только оценка, без слов";
    }
    const m = sections.get(section) ?? new Map<string, Acc>();
    const acc = m.get(key) ?? { id: key, title, rows: [] };
    acc.rows.push(r);
    m.set(key, acc);
    sections.set(section, m);
  }
  const stat = (a: Acc): ReportClusterStat => {
    const sorted = [...a.rows].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    return {
      id: a.id,
      title: a.title,
      count: a.rows.length,
      people: new Set(a.rows.map((r) => r.person)).size,
      avgRating: avg(a.rows.map((r) => r.rating).filter((n): n is number => typeof n === "number")),
      quotes: sorted
        .filter((r) => r.text)
        .slice(0, QUOTES_PER_CLUSTER)
        .map((r) => ({ text: r.text, at: r.createdAt, rating: r.rating })),
    };
  };
  const isService = (id: string) => id === RATING_ONLY_ID || id === PENDING_ID;
  const outSections: ReportSection[] = [...sections.entries()].map(([id, m]) => {
    const list = [...m.values()].map(stat).sort((a, b) => {
      if (isService(a.id) !== isService(b.id)) return isService(a.id) ? 1 : -1;
      return b.count - a.count || b.people - a.people || a.title.localeCompare(b.title, "ru");
    });
    const all = [...m.values()].flatMap((a) => a.rows);
    return {
      id,
      label: sectionLabel(id),
      count: all.length,
      avgRating: avg(all.map((r) => r.rating).filter((n): n is number => typeof n === "number")),
      clusters: list,
    };
  });
  outSections.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ru"));
  const top = outSections
    .flatMap((s) =>
      s.clusters
        .filter((c) => !isService(c.id))
        .map((c) => ({ ...c, section: s.id, sectionLabel: s.label })),
    )
    .sort((a, b) => b.count - a.count || b.people - a.people)
    .slice(0, 10);
  return {
    total: rows.length,
    people: new Set(rows.map((r) => r.person)).size,
    avgRating: avg(rows.map((r) => r.rating).filter((n): n is number => typeof n === "number")),
    sections: outSections,
    top,
  };
}

// ───────────────────────── CSV ─────────────────────────

/** Ячейка CSV: в кавычках, формулы (=, +, -, @) обезврежены апострофом, чтобы Excel не выполнил их. */
export function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** CSV всех ответов: дата, раздел, тема, тип, оценка, откуда, кнопка, текст. Без id и почт клиентов. */
export function feedbackCsv(rows: ReportRow[], clusters: ReportCluster[]): string {
  const byCluster = new Map(clusters.map((c) => [c.id, c]));
  const head = ["Дата", "Раздел", "Тема", "Тип", "Оценка", "Откуда", "Кнопка", "Клиент", "Ответ"];
  const lines = [head.map(csvCell).join(",")];
  for (const r of rows) {
    const cl = r.clusterId ? byCluster.get(r.clusterId) : undefined;
    const section = cl?.section ?? r.section;
    lines.push(
      [
        r.createdAt.slice(0, 19).replace("T", " "),
        sectionLabel(section),
        cl?.title ?? "",
        r.kind && (FEEDBACK_KINDS as readonly string[]).includes(r.kind)
          ? KIND_LABEL_RU[r.kind as FeedbackKind]
          : "",
        r.rating ?? "",
        r.context,
        r.choice ?? "",
        `№${r.person}`,
        r.text,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

// ───────────────────────── Последний раздел ─────────────────────────

const LAST_SECTION_KEY = "reels.okiLastSection";

/** Запоминаем раздел, где человек был (для точечного вопроса в «Чате»). Только вкладка. */
export function rememberVisitedSection(screen: string, now = Date.now()): void {
  const section = sectionForScreen(screen);
  if (!section) return;
  try {
    window.sessionStorage.setItem(LAST_SECTION_KEY, JSON.stringify({ section, at: now }));
  } catch {
    // Нет sessionStorage - вопрос будет общий.
  }
}

export function lastVisitedSection(now = Date.now()): FeedbackSection | null {
  try {
    const raw = window.sessionStorage.getItem(LAST_SECTION_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { section?: unknown; at?: unknown };
    if (
      isFeedbackSection(v.section) &&
      typeof v.at === "number" &&
      now - v.at <= LAST_SECTION_FRESH_MS
    )
      return v.section;
  } catch {
    // ignore
  }
  return null;
}
