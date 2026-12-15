import { askCabinetHelp } from "@/lib/cabinet-help.functions";
import type { HelpAnswer, HelpBilling } from "@/lib/cabinet-help";
import { cleanBilling } from "@/lib/chat-help-turns";
import { okiBlockText, type OkiBlock } from "@/lib/oki-gate";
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
    chatAccount?: { platform: string; username: string } | null;
  };
  turn?: { id: string; at: number; section?: string; keep?: boolean };
  voice?: boolean;
  autoPlayToken?: string;
  /** Озвучивать ответ. По умолчанию - да, если вопрос голосовой. */
  speak?: boolean;
  /** Модель ИИ из поля ввода «Чата» (ai-models.ts). */
  model?: string;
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
    return askCabinetHelp({
      data: { question: args.question, context: args.context as never, turn: args.turn, ...(args.model ? { model: args.model } : {}) },
    });
  }
  // Заглушка (нет подписки или настройка не завершена): ответа модели нет, но OKI произносит текст карточки, а не молчит.
  const sayBlocked = (res: HelpRes): HelpRes => {
    if (speak && !res.ok && res.blocked && !cancelled()) {
      if (args.autoPlayToken) markOkiAutoplayToken(args.autoPlayToken);
      void speakOkiText(okiBlockText(res.blocked, /[а-яё]/i.test(args.question) || !/[a-z]/i.test(args.question) ? "ru" : "en"), undefined, { epoch });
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
  const res = await askCabinetHelp({
    data: { question: args.question, context: args.context as never, turn: args.turn, voice: true },
  });
  if (cancelled()) return { ok: false, error: "cancelled" };
  if (speak && res.ok && res.answer.kind === "text" && args.autoPlayToken) {
    markOkiAutoplayToken(args.autoPlayToken);
    void speakOkiText(res.answer.text, undefined, { epoch });
  }
  return sayBlocked(res);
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
  const res = await fetch("/api/oki-voice-answer", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson", ...headers },
    signal,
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
