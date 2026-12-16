import { ANALYSIS_STALE_MS } from "./account-analysis";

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
  | { state: "pending"; startedAt: string | null }
  | { state: "idle" }
  | { state: "failed"; reason: "timeout" | "provider" | "analysis" }
  | { state: "unavailable"; reason: ChatAnalysisUnavailable; nextAt?: string | null }
);
export type RequestChatAnalysis = (input: ChatAnalysisInput) => Promise<ChatAccountAnalysis>;
export type ChatAnalysisWaitResult =
  ChatAccountAnalysis | { accountId: string; state: "waiting_timeout" };

const POLL_INTERVAL_MS = 5_000;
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

/** Один текст для новой карточки и для истории. В API сохранения этот текст не принимается. */
export function chatAnalysisAnswer(summary: string, lang: ChatAnalysisLang) {
  const followup = lang === "en"
    ? "Next step: pick an idea for a Reel about your product."
    : "Дальше можно придумать Reels про твой продукт.";
  return { kind: "text", text: summary + "\n\n" + followup, cta: "product_reel" } as const;
}
