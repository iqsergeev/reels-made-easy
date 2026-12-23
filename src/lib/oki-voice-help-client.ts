import { askCabinetHelp } from "@/lib/cabinet-help.functions";
import type { HelpAnswer, HelpBilling } from "@/lib/cabinet-help";
import { cleanBilling } from "@/lib/chat-help-turns";
import { okiBlockText, type OkiBlock } from "@/lib/oki-gate";
import { okiNetworkErrorText } from "@/lib/oki-reply-lang";
import { firstReadySentence, isUsableUtterance } from "./oki-voice";
import { authHeaders, getOkiVoiceEpoch, markOkiAutoplayToken, speakOkiText, trackOkiAbort } from "./oki-voice-client";
import { okiLatencyMark, okiLatencyServer } from "./oki-latency";

type HelpOk = { ok: true; intent: "hooks" | "help"; answer: HelpAnswer };
type HelpFail = { ok: false; error: string; blocked?: OkiBlock; account?: HelpBilling };
type HelpRes = HelpOk | HelpFail;

type AskArgs = {
  question: string;
  context: {
    section: string;
    calendarDay?: string | null;
    /** Активный аккаунт в контексте «Чата» (null - «Без аккаунта»). */
    chatAccount?: { id?: string; platform: string; username: string } | null;
    lang?: "ru" | "en";
    history?: { role: "user" | "assistant"; text: string }[];
    overlayState?: {
      stage: "awaiting_video" | "hooks_offered" | "awaiting_extra_text" | "awaiting_confirmation" | "rendering" | "done";
      videoName?: string | null;
      selectedHeadline?: string | null;
      extraText?: string | null;
    } | null;
  };
  turn?: { id: string; at: number; section?: string; keep?: boolean };
  voice?: boolean;
  autoPlayToken?: string;
  /** Озвучивать ответ. По умолчанию - да, если вопрос голосовой. */
  speak?: boolean;
  /** Модель ИИ из поля ввода «Чата» (ai-models.ts). */
  model?: string;
  /** Потоковый вывод текстового ответа: вызывается на каждый новый кусок текста. */
  onDelta?: (delta: string, full: string) => void;
};

/**
 * Для голосового вопроса читает поток ответа и начинает озвучку на первой законченной фразе.
 * Если поток недоступен - обычный быстрый голосовой запрос.
 */
export async function askCabinetHelpMaybeVoice(args: AskArgs): Promise<HelpRes> {
  const speak = args.speak ?? true;
  // Номер разговора на старте: отбой во время ответа отменяет и запрос, и озвучку, и запасной путь.
  const epoch = getOkiVoiceEpoch();
  const cancelled = () => getOkiVoiceEpoch() !== epoch;
  // Обрывок («А?», «Ак.») - не вопрос: ни ответа, ни действий.
  if (args.voice && !isUsableUtterance(args.question)) return { ok: false, error: "empty" };
  if (!args.voice) {
    return askTextHelp(args);
  }
  // Заглушка (нет подписки или настройка не завершена): ответа модели нет, но OKI произносит текст карточки, а не молчит.
  const sayBlocked = (res: HelpRes): HelpRes => {
    if (speak && !res.ok && res.blocked && !cancelled()) {
      if (args.autoPlayToken) markOkiAutoplayToken(args.autoPlayToken);
      void speakOkiText(okiBlockText(res.blocked, args.context.lang === "en" ? "en" : "ru"), undefined, { epoch });
    }
    return res;
  };
  try {
    const streamed = await streamVoiceHelp(args, speak, epoch);
    if (cancelled()) return { ok: false, error: "cancelled" };
    if (streamed) return sayBlocked(streamed);
  } catch {
    /* ниже запасной путь */
  }
  if (cancelled()) return { ok: false, error: "cancelled" };
  try {
    const streamed = await streamVoiceHelp(args, speak, epoch);
    if (cancelled()) return { ok: false, error: "cancelled" };
    if (streamed) return sayBlocked(streamed);
  } catch {
    /* ещё одна попытка потока, затем обычный запрос */
  }
  if (cancelled()) return { ok: false, error: "cancelled" };
  const res = await withClientTimeout(
    askCabinetHelp({
      data: { question: args.question, context: args.context as never, turn: args.turn, voice: true },
    }),
    VOICE_HELP_TIMEOUT_MS,
  );
  if (cancelled()) return { ok: false, error: "cancelled" };
  if (speak && res.ok && res.answer.kind === "text" && args.autoPlayToken) {
    markOkiAutoplayToken(args.autoPlayToken);
    void speakOkiText(res.answer.text, undefined, { epoch });
  }
  return sayBlocked(res);
}

const TEXT_HELP_TIMEOUT_MS = 95_000;
/** Пауза без единого байта от сервера (даже keepalive-пинга) - считаем поток оборванным. */
const STREAM_IDLE_TIMEOUT_MS = 120_000;
const VOICE_HELP_TIMEOUT_MS = 50_000;

function withClientTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error("timeout")), ms);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function askTextHelp(args: AskArgs): Promise<HelpRes> {
  if (typeof fetch === "function") {
    const streamed = await streamTextHelp(args);
    if (streamed !== "fallback") return streamed;
  }
  const run = () =>
    askCabinetHelp({
      data: { question: args.question, context: args.context as never, turn: args.turn, ...(args.model ? { model: args.model } : {}) },
    });
  try {
    return await withClientTimeout(run(), TEXT_HELP_TIMEOUT_MS);
  } catch {
    return await withClientTimeout(run(), TEXT_HELP_TIMEOUT_MS);
  }
}

async function streamTextHelp(args: AskArgs): Promise<HelpRes | "fallback"> {
  const lang = args.context.lang === "en" ? "en" : "ru";
  let gotDelta = false;
  const controller = new AbortController();
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const bumpIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(), STREAM_IDLE_TIMEOUT_MS);
  };
  try {
    const headers = await authHeaders();
    bumpIdle();
    const res = await fetch("/api/oki-chat-stream", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", ...headers },
      signal: controller.signal,
      body: JSON.stringify({
        question: args.question,
        context: args.context,
        turn: args.turn,
        ...(args.model ? { model: args.model } : {}),
      }),
    });
    if (!res.ok || !res.body) return "fallback";
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let done: HelpRes | null = null;
    for (;;) {
      const { value, done: eof } = await reader.read();
      bumpIdle();
      if (eof) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(":")) continue;
        const jsonPart = line.startsWith("data:") ? line.slice(5).trim() : line;
        const ev = parseEvent(jsonPart);
        if (!ev) continue;
        const typ = ev["type"];
        if (typ === "delta" && typeof ev["text"] === "string") {
          gotDelta = true;
          args.onDelta?.(typeof ev["delta"] === "string" ? ev["delta"] : "", ev["text"]);
        } else if (typ === "done") {
          if (ev["ok"] && ev["answer"]) {
            done = {
              ok: true,
              intent: ev["intent"] === "hooks" ? "hooks" : "help",
              answer: ev["answer"] as HelpAnswer,
            };
          } else {
            done = {
              ok: false,
              error: typeof ev["error"] === "string" ? ev["error"] : "unavailable",
              ...(ev["blocked"] === "subscription" || ev["blocked"] === "not_configured" || ev["blocked"] === "no_credits"
                ? { blocked: ev["blocked"] as OkiBlock }
                : {}),
              ...(cleanBilling(ev["account"]) ? { account: cleanBilling(ev["account"])! } : {}),
            };
          }
        }
      }
    }
    if (done) return done;
    return { ok: false, error: okiNetworkErrorText(lang) };
  } catch {
    if (!gotDelta) return "fallback";
    return { ok: false, error: okiNetworkErrorText(lang) };
  } finally {
    if (idleTimer) clearTimeout(idleTimer);
  }
}

async function streamVoiceHelp(args: AskArgs, speak: boolean, epoch: number): Promise<HelpRes | null> {
  const headers = await authHeaders();
  if (getOkiVoiceEpoch() !== epoch) return null;
  okiLatencyMark("answer_sent");
  const track = trackOkiAbort();
  try {
    return await readVoiceHelp(args, speak, epoch, headers, track.signal);
  } finally {
    track.release();
  }
}

async function readVoiceHelp(
  args: AskArgs,
  speak: boolean,
  epoch: number,
  headers: HeadersInit,
  signal: AbortSignal,
): Promise<HelpRes | null> {
  const timeout = AbortSignal.timeout(VOICE_HELP_TIMEOUT_MS);
  const combined = typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
  const res = await fetch("/api/oki-voice-answer", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson", ...headers },
    signal: combined,
    body: JSON.stringify({
      question: args.question,
      context: args.context,
      turn: args.turn,
    }),
  });
  if (!res.ok || !res.body) return null;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let startedSpeech = false;
  let done: HelpRes | null = null;
  const maybeSpeak = (text: string) => {
    if (!speak || startedSpeech || !text.trim() || getOkiVoiceEpoch() !== epoch) return;
    startedSpeech = true;
    okiLatencyMark("first_sentence");
    if (args.autoPlayToken) markOkiAutoplayToken(args.autoPlayToken);
    void speakOkiText(text, undefined, { epoch });
  };
  for (;;) {
    const { value, done: eof } = await reader.read();
    if (eof) break;
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() ?? "";
    for (const line of lines) {
      const ev = parseEvent(line);
      if (!ev) continue;
      const typ = ev["type"];
      const evText = ev["text"];
      if (typ === "delta" || typ === "sentence") okiLatencyMark("answer_first_event");
      if (typ === "timing" && ev["timing"] && typeof ev["timing"] === "object") okiLatencyServer(ev["timing"] as Record<string, number>);
      if (typ === "sentence" && typeof evText === "string") maybeSpeak(evText);
      if (typ === "delta" && typeof evText === "string" && !startedSpeech) {
        const first = firstReadySentence(evText);
        if (first) maybeSpeak(first);
      }
      if (typ === "done") {
        if (ev["ok"] && ev["answer"]) done = { ok: true, intent: ev["intent"] === "hooks" ? "hooks" : "help", answer: ev["answer"] as HelpAnswer };
        else done = { ok: false, error: typeof ev["error"] === "string" ? ev["error"] : "unavailable", ...(ev["blocked"] === "subscription" || ev["blocked"] === "not_configured" || ev["blocked"] === "no_credits" ? { blocked: ev["blocked"] as OkiBlock } : {}), ...(cleanBilling(ev["account"]) ? { account: cleanBilling(ev["account"])! } : {}) };
      }
    }
  }
  return done;
}

function parseEvent(line: string): Record<string, unknown> | null {
  const s = line.trim();
  if (!s) return null;
  try {
    const v = JSON.parse(s) as unknown;
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
