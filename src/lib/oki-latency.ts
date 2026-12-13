/**
 * Тайминги голосовой цепочки OKI (от конца речи до первого звука ответа).
 * Только миллисекунды по этапам: без текста реплик, токенов и ссылок.
 * Клиент копит метки в памяти и, если включено (localStorage «xreels-oki-latency» = 1 или ?okiLatency=1),
 * пишет одну строку в console.info на реплику.
 * 1.423: каждая реплика ещё и отправляется на сервер (только числа) через зарегистрированный приёмник.
 */

export type OkiLatencyMark =
  | "speech_end"
  | "silence_detected"
  | "recorder_stopped"
  | "audio_encoded"
  | "stt_sent"
  | "stt_done"
  | "answer_sent"
  | "answer_first_event"
  | "first_sentence"
  | "tts_sent"
  | "tts_ready"
  | "tts_first_byte"
  | "play_called"
  | "playback_started";

type Turn = {
  id: number;
  marks: Partial<Record<OkiLatencyMark, number>>;
  server: Record<string, number>;
  extra: Record<string, number>;
};

/** Чем закончилась реплика: звук пошёл, звук не стартовал за ~4 с (кнопка «Прослушать»), или её сменила следующая. */
export type OkiLatencyOutcome = "played" | "stuck" | "abandoned";
export type OkiLatencySink = (report: OkiLatencyReport & { outcome: OkiLatencyOutcome }) => void;

let turn: Turn | null = null;
let counter = 0;
let sink: OkiLatencySink | null = null;
let sentTurn = 0;

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function okiLatencyEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (new URLSearchParams(window.location.search).get("okiLatency") === "1") return true;
    return window.localStorage.getItem("xreels-oki-latency") === "1";
  } catch {
    return false;
  }
}

/** Новая реплика: конец речи пользователя (последний громкий кадр до паузы). */
export function okiLatencyStartTurn(speechEndAt?: number) {
  // Прошлая реплика не дошла до звука и не была отправлена - отправляем как «сменена следующей».
  if (turn && (turn.marks.stt_sent !== undefined || turn.marks.answer_sent !== undefined)) okiLatencyFlush("abandoned");
  counter += 1;
  turn = { id: counter, marks: { speech_end: speechEndAt ?? now() }, server: {}, extra: {} };
}

/** Число к реплике (попытки распознавания и т.п.). Только конечные числа. */
export function okiLatencyExtra(key: string, value: number) {
  if (!turn || !Number.isFinite(value)) return;
  turn.extra[key] = Math.round(value);
}

export function setOkiLatencySink(fn: OkiLatencySink | null) {
  sink = fn;
}

/** Отправляет отчёт текущей реплики приёмнику не больше одного раза на реплику. */
export function okiLatencyFlush(outcome: OkiLatencyOutcome) {
  if (!turn || !sink || sentTurn === turn.id) return;
  const report = okiLatencyReport();
  if (!report) return;
  sentTurn = turn.id;
  try {
    sink({ ...report, outcome });
  } catch {
    /* отчёт необязателен */
  }
}

export function okiLatencyMark(mark: OkiLatencyMark) {
  if (!turn) return;
  if (turn.marks[mark] !== undefined) return;
  turn.marks[mark] = now();
}

export function okiLatencyServer(timing: Record<string, number> | null | undefined) {
  if (!turn || !timing) return;
  for (const [k, v] of Object.entries(timing)) if (typeof v === "number" && Number.isFinite(v)) turn.server[k] = Math.round(v);
}

/** Разбор заголовка Server-Timing: "auth;dur=12, quota;dur=80". */
export function parseServerTiming(header: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!header) return out;
  for (const part of header.split(",")) {
    const m = part.trim().match(/^([a-z0-9_-]+);dur=([\d.]+)/i);
    if (m) out[m[1]!] = Math.round(Number(m[2]));
  }
  return out;
}

export type OkiLatencyReport = {
  turn: number;
  /** От конца речи до этапа, мс. */
  from_speech_end: Partial<Record<OkiLatencyMark, number>>;
  server: Record<string, number>;
  extra: Record<string, number>;
};

export function okiLatencyReport(): OkiLatencyReport | null {
  if (!turn) return null;
  const base = turn.marks.speech_end ?? 0;
  const from: Partial<Record<OkiLatencyMark, number>> = {};
  for (const [k, v] of Object.entries(turn.marks)) from[k as OkiLatencyMark] = Math.round((v as number) - base);
  return { turn: turn.id, from_speech_end: from, server: { ...turn.server }, extra: { ...turn.extra } };
}

export function okiLatencyFinish() {
  const report = okiLatencyReport();
  if (!report) return;
  const w = globalThis as unknown as { __okiLatency?: OkiLatencyReport[] };
  (w.__okiLatency ??= []).push(report);
  if (okiLatencyEnabled()) console.info("[oki-latency]", JSON.stringify(report));
  okiLatencyFlush("played");
}

/** Сервер: копилка длительностей этапов одного запроса. */
export function createServerStageTimer() {
  const t0 = Date.now();
  const stages: Record<string, number> = {};
  return {
    mark(name: string) {
      stages[name] = Date.now() - t0;
    },
    span(name: string, startedAt: number) {
      stages[name] = Date.now() - startedAt;
    },
    stages,
    header(): string {
      return Object.entries(stages)
        .map(([k, v]) => `${k};dur=${v}`)
        .join(", ");
    },
  };
}
