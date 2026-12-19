import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, Square } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";
import { COMPOSER_BTN } from "@/lib/composer-buttons";
import { newSttRequestId, transcribeOkiAudio } from "@/lib/oki-stt-client";
import { transcribeWithRetry } from "@/lib/oki-stt-retry";
import { stripOkiNoiseTags } from "@/lib/oki-noise-tags";
import { OKI_STT_MAX_SECONDS } from "@/lib/oki-voice";
import { useLang } from "@/lib/i18n";
import { useComposerBrowserDictation } from "@/lib/use-composer-browser-dictation";

const COPY = {
  ru: {
    browser: "Диктовать в браузере",
    browserNote: "Слова появятся по мере распознавания. Браузер может использовать свой сервис.",
    afterStop: "Текст появится после остановки записи.",
    useRecorder: "Браузер не смог распознать речь. Нажми ещё раз: текст появится после остановки.",
    permission: "Жду доступа к микрофону…",
  },
  en: {
    browser: "Dictate in the browser",
    browserNote: "Words appear as they’re recognized. Your browser may use its own speech service.",
    afterStop: "Text appears after you stop recording.",
    useRecorder: "Browser dictation is unavailable. Tap again to transcribe after recording.",
    permission: "Waiting for microphone access…",
  },
} as const;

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
 * Диктовка текста чата по явному нажатию. Браузер может вернуть текст в процессе речи.
 * Для неподдерживаемых браузеров сохраняется запись с обработкой после остановки.
 * Ни один вариант сам не отправляет сообщение.
 */
export function ChatMicButton({
  value,
  onChange,
  onInserted,
  disabled,
  locked = false,
  lockHint,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  onInserted?: () => void;
  disabled?: boolean;
  locked?: boolean;
  lockHint?: string;
  className?: string;
}) {
  const t = useT();
  const V = t.okiVoice;
  const { lang } = useLang();
  const copy = COPY[lang];
  const browser = useComposerBrowserDictation({
    value,
    onChange,
    lang,
    ...(onInserted ? { onInserted } : {}),
  });
  const cancelBrowser = browser.cancel;
  const [phase, setPhase] = useState<"idle" | "starting" | "recording" | "processing">("idle");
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
      startingRef.current = false;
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
      cancelBrowser();
      setPhase("idle");
      setNotice(null);
      setSecs(0);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") reset();
    };
    micResets.add(reset);
    window.addEventListener("pagehide", reset);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      micResets.delete(reset);
      window.removeEventListener("pagehide", reset);
      document.removeEventListener("visibilitychange", onVisibility);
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
  }, [cancelBrowser]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(id);
  }, [notice]);

  const finish = async (epoch: number, chunks: Blob[], mime: string) => {
    if (epoch !== epochRef.current) return;
    release();
    recRef.current = null;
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
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setNotice(V.unavailable);
      return;
    }
    startingRef.current = true;
    setPhase("starting");
    const epoch = ++epochRef.current;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      if (epoch !== epochRef.current) return;
      startingRef.current = false;
      setPhase("idle");
      setNotice(V.micDenied);
      return;
    }
    if (epoch !== epochRef.current) {
      stream.getTracks().forEach((tr) => tr.stop());
      return;
    }
    startingRef.current = false;
    const mime = pickMime();
    const chunks: Blob[] = [];
    let rec: MediaRecorder;
    try {
      rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((tr) => tr.stop());
      setPhase("idle");
      setNotice(V.unavailable);
      return;
    }
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    rec.onstop = () => void finish(epoch, chunks, rec.mimeType || mime);
    streamRef.current = stream;
    recRef.current = rec;
    try {
      rec.start();
    } catch {
      recRef.current = null;
      release();
      setPhase("idle");
      setNotice(V.unavailable);
      return;
    }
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

  const browserActive = browser.phase !== "idle";
  const currentPhase = browserActive ? browser.phase : phase;
  const recording = currentPhase === "recording";
  const processing = currentPhase === "processing";
  const starting = currentPhase === "starting";
  const capturing = recording || starting;
  const hint = recording ? (browserActive ? copy.browserNote : copy.afterStop) : null;
  const browserNotice =
    browser.notice === "unavailable"
      ? copy.useRecorder
      : browser.notice === "denied"
        ? V.micDenied
        : browser.notice === "noSpeech"
          ? V.noSpeech
          : null;
  const status = processing
    ? V.thinking
    : starting
      ? copy.permission
      : (notice ?? browserNotice ?? hint);

  function toggle() {
    if (locked) {
      setNotice(lockHint ?? "В платной подписке я говорю с тобой голосом");
      return;
    }
    if (processing || (disabled && !capturing)) return;
    if (browserActive) {
      browser.stop();
      return;
    }
    if (recording) {
      stop();
      return;
    }
    if (starting) {
      // Browser permission may resolve after the user cancels: release those tracks immediately.
      epochRef.current += 1;
      startingRef.current = false;
      setPhase("idle");
      return;
    }
    setNotice(null);
    if (!browser.tryStart()) void start();
  }

  return (
    <div className="relative flex shrink-0 items-center gap-1.5">
      {recording && (
        <span
          data-testid="chat-mic-timer"
          className="inline-flex items-center gap-1.5 text-[13px] tabular-nums text-red-500"
          aria-live="off"
        >
          <span
            className="size-2 animate-pulse rounded-full bg-red-500 motion-reduce:animate-none"
            aria-hidden="true"
          />
          {fmt(browserActive ? browser.secs : secs)}
        </span>
      )}
      <button
        type="button"
        data-testid="chat-mic"
        data-phase={currentPhase}
        onClick={toggle}
        disabled={processing || (disabled && !capturing)}
        aria-pressed={capturing}
        aria-disabled={locked || undefined}
        data-locked={locked ? "true" : undefined}
        aria-label={
          locked
            ? (lockHint ?? "В платной подписке я говорю с тобой голосом")
            : capturing
            ? t.chatFlow.voiceStop
            : processing
              ? V.thinking
              : browser.available
                ? copy.browser
                : t.chatFlow.voiceStart
        }
        title={
          locked
            ? (lockHint ?? "В платной подписке я говорю с тобой голосом")
            : capturing ? t.chatFlow.voiceStop : browser.available ? copy.browserNote : copy.afterStop
        }
        className={cn(
          COMPOSER_BTN,
          className,
          capturing && "!bg-red-600 !text-white hover:!bg-red-700",
        )}
      >
        {processing ? (
          <LoaderCircle
            className="size-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : capturing ? (
          <Square className="size-3.5 fill-current" aria-hidden="true" />
        ) : (
          <Mic className="size-5" aria-hidden="true" />
        )}
      </button>
      {status && (
        <p
          role="status"
          data-testid="chat-mic-notice"
          className="absolute bottom-full right-0 z-20 mb-2 w-56 rounded-xl border border-border bg-background px-3 py-2 text-[13px] leading-snug text-foreground shadow-md"
        >
          {status}
        </p>
      )}
    </div>
  );
}
