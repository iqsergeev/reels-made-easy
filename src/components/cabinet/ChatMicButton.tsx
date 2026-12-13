import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, Square } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import { COMPOSER_BTN } from "@/lib/composer-buttons";
import { newSttRequestId, transcribeOkiAudio } from "@/lib/oki-stt-client";
import { transcribeWithRetry } from "@/lib/oki-stt-retry";
import { stripOkiNoiseTags } from "@/lib/oki-noise-tags";
import { OKI_STT_MAX_SECONDS } from "@/lib/oki-voice";

/** Сброс записи при отправке сообщения: запись останавливается, её результат в поле не попадёт. */
const micResets = new Set<() => void>();
export function cancelChatMic() {
  for (const reset of [...micResets]) reset();
}

function pickMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  if (MediaRecorder.isTypeSupported("audio/webm")) return "audio/webm";
  if (MediaRecorder.isTypeSupported("audio/mp4")) return "audio/mp4";
  return "";
}

const fmt = (s: number) => Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");

/**
 * Микрофон в поле ввода чата: нажал - идёт запись (красная кнопка и таймер), нажал ещё раз - запись уходит на то же
 * распознавание, что и раньше у голоса OKI (/api/oki-stt, лимиты и подписка проверяет сервер), текст попадает в поле.
 * Сообщение само не отправляется: текст можно поправить и отправить кнопкой.
 */
export function ChatMicButton({
  value,
  onChange,
  onInserted,
  disabled,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  onInserted?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const t = useT();
  const V = t.okiVoice;
  const [phase, setPhase] = useState<"idle" | "recording" | "processing">("idle");
  const [secs, setSecs] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onInsertedRef = useRef(onInserted);
  onInsertedRef.current = onInserted;
  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const epochRef = useRef(0);
  const startingRef = useRef(false);

  const release = () => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    const reset = () => {
      epochRef.current += 1;
      const rec = recRef.current;
      recRef.current = null;
      if (rec && rec.state !== "inactive") {
        rec.onstop = null;
        try {
          rec.stop();
        } catch {
          /* уже остановлена */
        }
      }
      release();
      setPhase("idle");
      setSecs(0);
    };
    micResets.add(reset);
    return () => {
      micResets.delete(reset);
      epochRef.current += 1;
      const rec = recRef.current;
      recRef.current = null;
      if (rec && rec.state !== "inactive") {
        rec.onstop = null;
        try {
          rec.stop();
        } catch {
          /* уже остановлена */
        }
      }
      release();
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const finish = async (epoch: number, chunks: Blob[], mime: string) => {
    release();
    recRef.current = null;
    if (epoch !== epochRef.current) return;
    const blob = new Blob(chunks, { type: mime || "audio/webm" });
    if (blob.size < 200) {
      setPhase("idle");
      setNotice(V.noSpeech);
      return;
    }
    setPhase("processing");
    const reqId = newSttRequestId();
    const res = await transcribeWithRetry((signal) => transcribeOkiAudio(blob, reqId, signal), {
      isCancelled: () => epoch !== epochRef.current,
    });
    if (epoch !== epochRef.current) return;
    setPhase("idle");
    if (!res.ok) {
      setNotice(
        res.error === "subscription"
          ? V.subscription
          : res.error === "limit"
            ? V.limit
            : res.error === "empty" || res.error === "noSpeech"
              ? V.empty
              : V.unavailable,
      );
      return;
    }
    const heard = stripOkiNoiseTags(res.text).trim();
    if (!heard) {
      setNotice(V.empty);
      return;
    }
    const cur = valueRef.current;
    onChangeRef.current(cur.trim() ? cur.replace(/\s+$/, "") + " " + heard : heard);
    onInsertedRef.current?.();
  };

  const start = async () => {
    if (disabled || startingRef.current) return;
    setNotice(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setNotice(V.unavailable);
      return;
    }
    startingRef.current = true;
    const epoch = ++epochRef.current;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      startingRef.current = false;
      setNotice(V.micDenied);
      return;
    }
    startingRef.current = false;
    if (epoch !== epochRef.current) {
      stream.getTracks().forEach((tr) => tr.stop());
      return;
    }
    const mime = pickMime();
    const chunks: Blob[] = [];
    let rec: MediaRecorder;
    try {
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((tr) => tr.stop());
      setNotice(V.unavailable);
      return;
    }
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => void finish(epoch, chunks, rec.mimeType || mime);
    streamRef.current = stream;
    recRef.current = rec;
    rec.start();
    setSecs(0);
    setPhase("recording");
    let n = 0;
    timerRef.current = window.setInterval(() => {
      n += 1;
      setSecs(n);
      if (n >= OKI_STT_MAX_SECONDS) stop();
    }, 1000);
  };

  const stop = () => {
    const rec = recRef.current;
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {
        /* уже остановлена */
      }
    }
  };

  const recording = phase === "recording";
  const processing = phase === "processing";
  return (
    <div className="relative flex shrink-0 items-center gap-1.5">
      {recording && (
        <span
          data-testid="chat-mic-timer"
          className="inline-flex items-center gap-1.5 text-[13px] tabular-nums text-red-500"
          aria-live="off"
        >
          <span className="size-2 animate-pulse rounded-full bg-red-500 motion-reduce:animate-none" aria-hidden="true" />
          {fmt(secs)}
        </span>
      )}
      <button
        type="button"
        data-testid="chat-mic"
        data-phase={phase}
        onClick={() => (recording ? stop() : void start())}
        disabled={disabled || processing}
        aria-pressed={recording}
        aria-label={recording ? t.chatFlow.voiceStop : processing ? V.thinking : t.chatFlow.voiceStart}
        title={recording ? t.chatFlow.voiceStop : t.chatFlow.voiceStart}
        className={cn(COMPOSER_BTN, className, recording && "!bg-red-600 !text-white hover:!bg-red-700")}
      >
        {processing ? (
          <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : recording ? (
          <Square className="size-3.5 fill-current" aria-hidden="true" />
        ) : (
          <Mic className="size-5" aria-hidden="true" />
        )}
      </button>
      {(processing || notice) && (
        <p
          role="status"
          data-testid="chat-mic-notice"
          className="absolute bottom-full right-0 z-20 mb-2 w-56 rounded-xl border border-border bg-background px-3 py-2 text-[13px] leading-snug text-foreground shadow-md"
        >
          {processing ? V.thinking : notice}
        </p>
      )}
    </div>
  );
}
