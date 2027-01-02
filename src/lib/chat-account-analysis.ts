import { ANALYSIS_STALE_MS } from "./account-analysis";
import { stripAnalysisLabels, type OkiAnalysisStage } from "./oki-analysis-display";

export type ChatAnalysisLang = "ru" | "en";
export type ChatAnalysisInput = {
  accountId: string;
  action: "start" | "status";
  lang: ChatAnalysisLang;
};
export type ChatAnalysisUnavailable =
  "subscription" | "not_configured" | "no_key" | "no_account" | "not_ready" | "load" | "cooldown";
export type ChatAccountAnalysis = { accountId: string } & (
  | { state: "ready"; summary: string; analyzedAt: string | null; username?: string | null }
  | { state: "pending"; startedAt: string | null; stage?: OkiAnalysisStage | undefined }
  | { state: "idle" }
  | { state: "failed"; reason: "timeout" | "provider" | "analysis" }
  | { state: "failed"; reason: "billing_unavailable"; previous?: { analyzedAt: string; summary: string } }
  | { state: "unavailable"; reason: ChatAnalysisUnavailable; nextAt?: string | null }
);
export type RequestChatAnalysis = (input: ChatAnalysisInput) => Promise<ChatAccountAnalysis>;
export type ChatAnalysisWaitResult =
  ChatAccountAnalysis | { accountId: string; state: "waiting_timeout" };

const POLL_INTERVAL_MS = 2_000;
const REQUEST_TIMEOUT_MS = 15_000;

function createWait<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
  timeoutMs: number,
): Promise<T> {
  const err = () => signal?.reason ?? new DOMException("Aborted", "AbortError");
  if (signal?.aborted) return Promise.reject(err());
  let clean: () => void = () => {};
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(err());
    const timer = setTimeout(
      () => reject(new DOMException("Request timed out", "TimeoutError")),
      timeoutMs,
    );
    signal?.addEventListener("abort", onAbort, { once: true });
    clean = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    void work.then(resolve, reject);
  }).finally(clean);
}

export function withAnalysisTimeout<T>(work: Promise<T>, signal: AbortSignal | undefined, timeoutMs: number): Promise<T> {
  return createWait(work, signal, timeoutMs);
}

/** Только запросы статуса. Отмена/таймаут закрывают ожидание в чате, не отменяя уже начатый разбор. */
export async function waitForChatAccountAnalysis(
  request: RequestChatAnalysis,
  accountId: string,
  opts: {
    lang?: ChatAnalysisLang;
    signal?: AbortSignal;
    timeoutMs?: number;
    intervalMs?: number;
  } = {},
): Promise<ChatAnalysisWaitResult> {
  const { signal, lang = "ru" } = opts;
  const deadline = Date.now() + Math.max(0, opts.timeoutMs ?? ANALYSIS_STALE_MS);
  let failures = 0;
  while (Date.now() < deadline) {
    signal?.throwIfAborted();
    try {
      const result = await createWait(
        Promise.resolve().then(() => {
          signal?.throwIfAborted();
          return request({ accountId, action: "status", lang });
        }),
        signal,
        Math.min(deadline - Date.now(), REQUEST_TIMEOUT_MS),
      );
      // UI никогда не покажет ответ другой строки, даже при смене аккаунта во время запроса.
      if (result.accountId !== accountId)
        return { accountId, state: "unavailable", reason: "load" };
      failures = 0;
      if (result.state !== "pending") return result;
    } catch (e) {
      signal?.throwIfAborted();
      if (Date.now() >= deadline) break;
      if (++failures >= 3) return { accountId, state: "unavailable", reason: "load" };
    }
    const delay = Math.min(deadline - Date.now(), Math.max(1, opts.intervalMs ?? POLL_INTERVAL_MS));
    if (delay <= 0) break;
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        clearTimeout(timer);
        reject(signal?.reason);
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, delay);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  }
  return { accountId, state: "waiting_timeout" };
}

const productQuestions = {
  ru: ["Предложи хуки для видео Reels прямо в чате.", "Что продаю:", "Кому:"],
  en: ["Suggest hooks for Reel videos here in chat.", "What I sell:", "Who it is for:"],
} as const;

/** Старые черновики в поле ввода начинались с просьбы про три хука. */
const LEGACY_PRODUCT_OPENING = {
  ru: "Предложи три хука для Reels прямо в чате.",
  en: "Suggest three Reel hooks here in chat.",
} as const;

export function productHookDraft(lang: ChatAnalysisLang) {
  return productQuestions[lang].join("\n") + " ";
}

function productHookFact(lines: string[], label: string) {
  const fact = lines.find((line) => line.startsWith(label))?.slice(label.length) ?? "";
  return fact.replace(/https?:\/\/\S+/giu, "")
    .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/[{}<>()[\]#*_`«»“”"]/gu, "").replace(/\b(?:cabinet|javascript):\S+/giu, "")
    .replace(/[—–]/gu, "-").replace(/\s+/gu, " ").trim().slice(0, 120);
}

export function readProductHookDraft(question: string): { lang: ChatAnalysisLang; product: string; audience: string } | null {
  const lines = question.split(/\r?\n/u).map((line) => line.trim());
  for (const lang of ["ru", "en"] as const) {
    const [opening, product, audience] = productQuestions[lang];
    if (lines[0] !== opening && lines[0] !== LEGACY_PRODUCT_OPENING[lang]) continue;
    return { lang, product: productHookFact(lines, product), audience: productHookFact(lines, audience) };
  }
  return null;
}

/** Аварийный текстовый маршрут: только введённые человеком товар и аудитория, без модели или действий. */
export function localProductHookAnswer(question: string): { kind: "text"; text: string } | null {
  const draft = readProductHookDraft(question);
  if (!draft) return null;
  const { lang, product, audience } = draft;
  if (!product || !audience) return { kind: "text", text: lang === "en"
    ? "Fill in both lines: what you sell and who it's for."
    : "Допиши в двух строках, что продаёшь и кому." };
  const lines = lang === "en"
    ? [
        "Draft hooks (without account analysis)",
        `1. “${audience}”: how do you tell if “${product}” is right for you?`,
        `2. What should you check before choosing “${product}”?`,
        `3. Curious about “${product}”? Start with this question: what do you actually need it for?`,
      ]
    : [
        "Черновые хуки (без разбора аккаунта)",
        `1. «${audience}»: как понять, подойдёт ли тебе «${product}»?`,
        `2. Что проверить перед тем, как выбрать «${product}»?`,
        `3. Присматриваешься к «${product}»? Начни с вопроса: какую задачу ты хочешь решить?`,
      ];
  return { kind: "text", text: lines.join("\n") };
}

/** Один текст для новой карточки и для истории. В API сохранения этот текст не принимается. */
export function chatAnalysisAnswer(summary: string, lang: ChatAnalysisLang) {
  const followup = lang === "en"
    ? "Next step: pick an idea for a Reel about your product."
    : "Дальше можно придумать Reels про твой продукт.";
  return { kind: "text", text: stripAnalysisLabels(summary) + "\n\n" + followup, cta: "product_reel" } as const;
}
