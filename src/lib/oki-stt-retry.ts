/**
 * Распознавание речи на клиенте (1.423): первая попытка ждёт до 8 с, и если ответа нет - обрывается и
 * запрос повторяется один раз (с тем же номером запроса, поэтому сервер не считает лимит дважды и не
 * распознаёт запись второй раз). Вторая попытка ждёт дольше, итого не больше ~22 с.
 */
export const OKI_STT_ATTEMPT_TIMEOUTS_MS = [8_000, 14_000] as const;
/** Верхняя граница ожидания распознавания целиком. */
export const OKI_STT_TOTAL_CAP_MS = OKI_STT_ATTEMPT_TIMEOUTS_MS[0] + OKI_STT_ATTEMPT_TIMEOUTS_MS[1];

export type SttResult = { ok: true; text: string; timing?: Record<string, number> } | { ok: false; error: string };

export type SttAttemptReport = { attempt: number; reason: "network" | "timeout" | "unavailable" };

export async function transcribeWithRetry(
  call: (signal: AbortSignal, attempt: number) => Promise<SttResult>,
  opts: {
    /** Один таймаут на обе попытки (для тестов). */
    timeoutMs?: number;
    timeoutsMs?: readonly [number, number];
    isCancelled?: () => boolean;
    onRetry?: (r: SttAttemptReport) => void;
  } = {},
): Promise<SttResult> {
  const timeouts = opts.timeoutsMs ?? (opts.timeoutMs ? ([opts.timeoutMs, opts.timeoutMs] as const) : OKI_STT_ATTEMPT_TIMEOUTS_MS);
  let last: SttResult = { ok: false, error: "unavailable" };
  for (let attempt = 1; attempt <= 2; attempt++) {
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeouts[attempt - 1]);
    let reason: SttAttemptReport["reason"] | null = null;
    try {
      const res = await call(ctrl.signal, attempt);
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
