import { askCabinetHelp } from "@/lib/cabinet-help.functions";
import type { HelpAnswer } from "@/lib/cabinet-help";
import { firstReadySentence } from "./oki-voice";
import { authHeaders, markOkiAutoplayToken, speakOkiText } from "./oki-voice-client";
import { okiLatencyMark, okiLatencyServer } from "./oki-latency";

type HelpOk = { ok: true; intent: "hooks" | "help"; answer: HelpAnswer };
type HelpFail = { ok: false; error: string };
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
  if (!args.voice) {
    return askCabinetHelp({
      data: { question: args.question, context: args.context as never, turn: args.turn, ...(args.model ? { model: args.model } : {}) },
    });
  }
  try {
    const streamed = await streamVoiceHelp(args, speak);
    if (streamed) return streamed;
  } catch {
    /* ниже запасной путь */
  }
  const res = await askCabinetHelp({
    data: { question: args.question, context: args.context as never, turn: args.turn, voice: true },
  });
  if (speak && res.ok && res.answer.kind === "text" && args.autoPlayToken) {
    markOkiAutoplayToken(args.autoPlayToken);
    void speakOkiText(res.answer.text);
  }
  return res;
}

async function streamVoiceHelp(args: AskArgs, speak: boolean): Promise<HelpRes | null> {
  const headers = await authHeaders();
  okiLatencyMark("answer_sent");
  const res = await fetch("/api/oki-voice-answer", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/x-ndjson", ...headers },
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
    if (!speak || startedSpeech || !text.trim()) return;
    startedSpeech = true;
    okiLatencyMark("first_sentence");
    if (args.autoPlayToken) markOkiAutoplayToken(args.autoPlayToken);
    void speakOkiText(text);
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
        else done = { ok: false, error: typeof ev["error"] === "string" ? ev["error"] : "unavailable" };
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
