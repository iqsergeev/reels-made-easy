/** Отображение разбора аккаунта: служебные пометки модели не попадают к пользователю. */
export type OkiAnalysisStage = "checking" | "fetching" | "writing" | "saving";

export function stripAnalysisLabels(text: string): string {
  return text.replace(
    /(^|[\n\r]|:[ \t]+)([ \t]*(?:[-+•]+[ \t]*)?)(?:\*{1,2}|_{1,2}|\[)?(?:Факт|Fact)(?:\*{1,2}|_{1,2})?[ \t]*:[ \t]*(?:\*{1,2}|_{1,2}|\])?[ \t]*/giu,
    (_m: string, before: string, bullet: string) => before + bullet,
  );
}

const norm = (s: string | null | undefined) =>
  (s ?? "").trim().replace(/^@+/, "").toLowerCase().replace(/\.$/, "");

export function sameHandle(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = norm(a);
  return Boolean(x) && x === norm(b);
}

/** Готовый разбор в сообщении OKI, в том числе публичный. */
export function analyzedHandleFromText(
  text: string | undefined | null,
): { handle: string | null; public?: boolean } | null {
  if (!text) return null;
  const t = text.trim();
  const full = t.match(
    /^(?:Разбор|Analysis of)\s+(@[A-Za-z0-9._]+|выбранного аккаунта|the selected account)\s*\n/u,
  );
  if (
    full &&
    /(?:Дальше можно придумать Reels про твой продукт\.|Next step: pick an idea for a Reel about your product\.)/u.test(
      t,
    )
  )
    return { handle: full[1]!.startsWith("@") ? norm(full[1]) : null };
  const pub = t.match(
    /^(?:Глянул\s+@([A-Za-z0-9._]+)\s+по открытым данным|Looked at\s+@([A-Za-z0-9._]+)\s+from public data)/u,
  );
  if (pub) return { handle: norm(pub[1] ?? pub[2]), public: true };
  return null;
}

export function isCompletedAnalysisText(text: string | undefined | null): boolean {
  return analyzedHandleFromText(text) !== null;
}

export function analysisMessageForDisplay(turn: { id: string }, text: string): string {
  return turn.id.startsWith("analysis-") || isCompletedAnalysisText(text)
    ? stripAnalysisLabels(text)
    : text;
}

export type AnalysisTextTurn = {
  id: string;
  user: string;
  answer?: unknown;
};

export function turnText(turn: AnalysisTextTurn | undefined): string {
  const a = turn?.answer as { kind?: string; text?: unknown; summary?: unknown } | undefined;
  if (!a) return "";
  if (typeof a.text === "string") return a.text;
  if (typeof a.summary === "string") return a.summary;
  return "";
}

/** Явная команда: «Разбери @ник», «Проанализируй instagram.com/ник». */
export function explicitAnalysisHandle(text: string): string | null {
  const m = text
    .trim()
    .match(
      /^(?:(?:пожалуйста|давай|oki|оки)[,\s]+)*(?:разбери(?:\s+аккаунт)?|проанализируй(?:\s+аккаунт)?|сделай\s+разбор(?:\s+аккаунта)?|analyze(?:\s+(?:the\s+)?account)?|analyse(?:\s+(?:the\s+)?account)?)\s+(?:@([A-Za-z0-9._]{2,30})|(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{2,30})\/?)[.!]?$/iu,
    );
  const h = m?.[1] ?? m?.[2];
  if (!h || /^(p|reel|reels|stories|explore)$/i.test(h)) return null;
  return norm(h);
}

export function isPublicAuditRequest(text: string): boolean {
  const t = text.trim();
  return (
    /^@[A-Za-z0-9._]{2,30}$/.test(t) ||
    /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/[A-Za-z0-9._]{2,30}\/?$/i.test(t) ||
    explicitAnalysisHandle(t) !== null
  );
}

export function alreadyAnalyzedText(lang: "ru" | "en", handle?: string | null): string {
  const h = norm(handle);
  if (lang === "en") {
    const name = h ? "@" + h : "the selected account";
    return (
      "I already have the analysis of " +
      name +
      ". Pick a next step below: a Reel script based on it or a content plan."
    );
  }
  const name = h ? "@" + h : "выбранного аккаунта";
  return (
    "Разбор " +
    name +
    " уже готов. Выбери, что сделать дальше: сценарий ролика или контент-план по этому разбору."
  );
}

export function isAlreadyAnalyzedText(text: string | undefined): boolean {
  if (!text) return false;
  const t = text.trim();
  return /^(?:Разбор (?:@[A-Za-z0-9._]+|выбранного аккаунта) уже готов\. Выбери, что сделать дальше: сценарий ролика или контент-план по этому разбору\.|I already have the analysis of (?:@[A-Za-z0-9._]+|the selected account)\. Pick a next step below: a Reel script based on it or a content plan\.)$/u.test(
    t,
  );
}

export function analysisScriptPrompt(lang: "ru" | "en", handle?: string | null): string {
  const h = norm(handle);
  if (lang === "en")
    return (
      "Write a Reel script based on the existing analysis" +
      (h ? " of @" + h : " of my account") +
      ". Give me the finished script with a hook, main part and ending."
    );
  return (
    "Напиши сценарий ролика на основе готового разбора" +
    (h ? " @" + h : " моего аккаунта") +
    ". Сразу дай готовый сценарий с хуком, основной частью и финалом."
  );
}

export function analysisPlanPrompt(lang: "ru" | "en", handle?: string | null): string {
  const h = norm(handle);
  if (lang === "en")
    return (
      "Build a content plan for 7 days based on the existing analysis" +
      (h ? " of @" + h : " of my account") +
      "."
    );
  return (
    "Составь контент-план на 7 дней на основе готового разбора" +
    (h ? " @" + h : " моего аккаунта") +
    "."
  );
}
