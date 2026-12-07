/**
 * Сообщения о дневном лимите со сроком: «откроются через 3 ч 20 мин».
 * Счётчик вопросов и генераций в чате живёт по суткам UTC (onboarding-chat.functions: today()),
 * поэтому срок - до ближайшей полуночи UTC. Для лимита «за последние 24 часа» срок считает сервер сам.
 */
export type LimitLang = "ru" | "en";
export type LimitKind = "questions" | "generations" | "breakdowns" | "clarifications" | "any";

const DAY_MS = 24 * 3600 * 1000;

/** Сколько мс до ближайшей полуночи UTC (сброса дневного счётчика). Всегда от 1 мс до суток. */
export function msUntilNextUtcDay(now: number = Date.now()): number {
  const next = Math.floor(now / DAY_MS) * DAY_MS + DAY_MS;
  return Math.max(1, next - now);
}

/** «3 ч 20 мин», «40 мин», «2 ч». Минуты округляются вверх, меньше минуты - «1 мин». */
export function formatWait(ms: number, lang: LimitLang = "ru"): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  const hu = lang === "en" ? "h" : "ч";
  const mu = lang === "en" ? "min" : "мин";
  if (h === 0) return `${m} ${mu}`;
  if (m === 0) return `${h} ${hu}`;
  return `${h} ${hu} ${m} ${mu}`;
}

const RU_OPEN: Record<LimitKind, string> = {
  questions: "Новые вопросы откроются",
  generations: "Новые генерации откроются",
  breakdowns: "Новые разборы откроются",
  clarifications: "Новые уточнения откроются",
  any: "Новые запросы откроются",
};
const EN_OPEN: Record<LimitKind, string> = {
  questions: "New questions open",
  generations: "New generations open",
  breakdowns: "New breakdowns open",
  clarifications: "New clarifications open",
  any: "New requests open",
};

/** «Новые вопросы откроются через 3 ч 20 мин». */
export function limitOpensIn(kind: LimitKind, lang: LimitLang, ms: number = msUntilNextUtcDay()): string {
  const wait = formatWait(ms, lang);
  return lang === "en" ? `${EN_OPEN[kind]} in ${wait}` : `${RU_OPEN[kind]} через ${wait}`;
}

/** Сообщение о лимите: причина и срок. `skip` - добавка «или пропусти шаг». */
export function dailyLimitMessage(
  kind: LimitKind,
  lang: LimitLang,
  opts: { ms?: number; skip?: boolean } = {},
): string {
  const opens = limitOpensIn(kind, lang, opts.ms);
  if (lang === "en") {
    const what: Record<LimitKind, string> = {
      questions: "Daily question limit reached (15 a day).",
      generations: "Daily generation limit reached.",
      breakdowns: "Daily breakdown limit reached.",
      clarifications: "Daily clarification limit reached.",
      any: "Daily limit reached.",
    };
    return `${what[kind]} ${opens}${opts.skip ? ", or skip this step" : ""}.`;
  }
  const what: Record<LimitKind, string> = {
    questions: "На сегодня лимит вопросов исчерпан - 15 в день.",
    generations: "На сегодня лимит генераций исчерпан.",
    breakdowns: "На сегодня лимит разборов исчерпан.",
    clarifications: "На сегодня лимит уточнений исчерпан.",
    any: "На сегодня лимит исчерпан.",
  };
  return `${what[kind]} ${opens}${opts.skip ? " или пропусти шаг" : ""}.`;
}

/** Это сообщение о дневном лимите со сроком (для показа строки про MCP рядом). */
export function isDailyLimitMessage(text: string | null | undefined): boolean {
  if (!text) return false;
  return /Новые [а-яё]+ откроются через \d|New [a-z]+ open in \d/.test(text);
}
