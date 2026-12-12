/**
 * Распознавание речи на клиенте (1.421): ждём ответ до 25 с и один раз повторяем запрос,
 * если сеть оборвалась, время вышло или сервер ответил «недоступно». Сам сервер распознавания не трогаем.
 */
export const OKI_STT_CLIENT_TIMEOUT_MS = 25_000;

export type SttResult = { ok: true; text: string; timing?: Record<string, number> } | { ok: false; error: string };

export type SttAttemptReport = { attempt: number; reason: "network" | "timeout" | "unavailable" };

export async function transcribeWithRetry(
  call: (signal: AbortSignal) => Promise<SttResult>,
  opts: { timeoutMs?: number; isCancelled?: () => boolean; onRetry?: (r: SttAttemptReport) => void } = {},
): Promise<SttResult> {
  const timeoutMs = opts.timeoutMs ?? OKI_STT_CLIENT_TIMEOUT_MS;
  let last: SttResult = { ok: false, error: "unavailable" };
  for (let attempt = 1; attempt <= 2; attempt++) {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);
    let reason: SttAttemptReport["reason"] | null = null;
    try {
      const res = await call(ctrl.signal);
      if (res.ok) return res;
      last = res;
      // Пустая речь, лимит и слишком большой файл повтором не лечатся.
      if (res.error !== "unavailable") return res;
      reason = "unavailable";
    } catch {
      last = { ok: false, error: "unavailable" };
      reason = timedOut ? "timeout" : "network";
    } finally {
      clearTimeout(timer);
    }
    if (opts.isCancelled?.()) return last;
    if (attempt === 1 && reason) opts.onRetry?.({ attempt, reason });
  }
  return last;
}
