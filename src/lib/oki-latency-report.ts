/**
 * Отправка таймингов голосовой реплики на сервер (1.423): в журнал уходит строка [oki-voice] со stage client-timing.
 * Только числа: миллисекунды по этапам от конца речи, серверные длительности и счётчики. Ни текста речи, ни токенов.
 */
import { setOkiLatencySink, type OkiLatencyOutcome, type OkiLatencyReport } from "./oki-latency";
import { reportOkiLatency } from "./oki-voice.functions";

export type OkiLatencyPayload = {
  turn: number;
  outcome: OkiLatencyOutcome;
  from_speech_end: Record<string, number>;
  server: Record<string, number>;
  extra: Record<string, number>;
};

function numbersOnly(src: Record<string, number | undefined> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!src) return out;
  for (const [k, v] of Object.entries(src)) {
    if (/^[a-z0-9_]{1,32}$/.test(k) && typeof v === "number" && Number.isFinite(v)) out[k] = Math.round(v);
    if (Object.keys(out).length >= 40) break;
  }
  return out;
}

export function buildOkiLatencyPayload(r: OkiLatencyReport & { outcome: OkiLatencyOutcome }): OkiLatencyPayload {
  return {
    turn: Math.max(0, Math.round(r.turn)),
    outcome: r.outcome,
    from_speech_end: numbersOnly(r.from_speech_end),
    server: numbersOnly(r.server),
    extra: numbersOnly(r.extra),
  };
}

let installed = false;

/** Один раз за вкладку: подключает отправку таймингов. Сбой отправки голос не трогает. */
export function installOkiLatencyReporter() {
  if (installed) return;
  installed = true;
  setOkiLatencySink((r) => {
    try {
      void reportOkiLatency({ data: buildOkiLatencyPayload(r) }).catch(() => undefined);
    } catch {
      /* отчёт необязателен */
    }
  });
}

export function resetOkiLatencyReporterForTests() {
  installed = false;
  setOkiLatencySink(null);
}
