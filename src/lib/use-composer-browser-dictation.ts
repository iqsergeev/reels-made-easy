import { useCallback, useEffect, useRef, useState } from "react";
import { browserSpeech, browserSpeechText, type BrowserSpeech } from "./browser-dictation";
import { OKI_INPUT_MAX } from "./oki-input";
import { stripOkiNoiseTags } from "./oki-noise-tags";
import { OKI_STT_MAX_SECONDS } from "./oki-voice";

type ActivePhase = "starting" | "recording" | "processing";
type Phase = "idle" | ActivePhase;
type Notice = "unavailable" | "denied" | "noSpeech" | null;
type Session = {
  recognizer: BrowserSpeech;
  phase: ActivePhase;
  startingText: string;
  lastText: string;
  spoken: boolean;
  timeout: number | null;
  timer: number | null;
};

const FIRST_RESULT_TIMEOUT_MS = 15_000;
const STOP_GRACE_MS = 1_500;

function release(session: Session) {
  if (session.timeout !== null) window.clearTimeout(session.timeout);
  if (session.timer !== null) window.clearInterval(session.timer);
  session.timeout = null;
  session.timer = null;
}

/** One native microphone session, never in parallel with MediaRecorder. */
export function useComposerBrowserDictation({
  value,
  onChange,
  onInserted,
  lang,
}: {
  value: string;
  onChange: (text: string) => void;
  onInserted?: () => void;
  lang: "ru" | "en";
}) {
  const [available, setAvailable] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [secs, setSecs] = useState(0);
  const [notice, setNotice] = useState<Notice>(null);
  const active = useRef<Session | null>(null);
  const fallbackOnNextTap = useRef(false);
  const latest = useRef({ value, onChange, onInserted });
  latest.current = { value, onChange, onInserted };

  const dispose = useCallback(() => {
    const session = active.current;
    active.current = null;
    if (!session) return;
    release(session);
    const rec = session.recognizer;
    rec.onstart = rec.onresult = rec.onerror = rec.onend = null;
    try {
      rec.abort();
    } catch {
      /* Browser already stopped. */
    }
  }, []);

  useEffect(() => {
    setAvailable(Boolean(browserSpeech()));
    return dispose;
  }, [dispose]);

  const cancel = useCallback(() => {
    dispose();
    setNotice(null);
    setPhase("idle");
    setSecs(0);
  }, [dispose]);

  function finish(session: Session, error: Notice = null) {
    if (active.current !== session) return;
    dispose();
    setPhase("idle");
    if (error === "unavailable") {
      fallbackOnNextTap.current = true;
      setAvailable(false);
    }
    setNotice(error ?? (session.spoken ? null : "noSpeech"));
    if (session.spoken) latest.current.onInserted?.();
  }

  function stop() {
    const session = active.current;
    if (!session) return;
    if (session.phase === "starting") {
      cancel();
      return;
    }
    if (session.phase !== "recording") return;
    release(session);
    session.phase = "processing";
    setPhase("processing");
    // Retain a possible final result, but don't wait indefinitely for an end event.
    session.timeout = window.setTimeout(() => finish(session), STOP_GRACE_MS);
    try {
      session.recognizer.stop();
    } catch {
      finish(session);
    }
  }

  function tryStart(): boolean {
    if (active.current) return true;
    const Ctor = fallbackOnNextTap.current ? null : browserSpeech();
    if (!Ctor) {
      setNotice(null);
      return false;
    }
    let rec: BrowserSpeech;
    try {
      rec = new Ctor();
    } catch {
      setNotice("unavailable");
      setAvailable(false);
      fallbackOnNextTap.current = true;
      return true;
    }
    const session: Session = {
      recognizer: rec,
      phase: "starting",
      startingText: latest.current.value,
      lastText: latest.current.value,
      spoken: false,
      timeout: null,
      timer: null,
    };
    active.current = session;
    rec.lang = lang === "en" ? "en-US" : "ru-RU";
    rec.interimResults = true;
    rec.continuous = true;
    const onStart = () => {
      if (active.current !== session || session.phase !== "starting") return;
      session.phase = "recording";
      setPhase("recording");
      // A stalled service must not stay armed invisibly.
      if (session.timeout !== null) window.clearTimeout(session.timeout);
      session.timeout = window.setTimeout(
        () => finish(session, "unavailable"),
        FIRST_RESULT_TIMEOUT_MS,
      );
      let elapsed = 0;
      session.timer = window.setInterval(() => {
        setSecs(++elapsed);
        if (elapsed >= OKI_STT_MAX_SECONDS) stop();
      }, 1000);
    };
    rec.onstart = onStart;
    rec.onresult = (event) => {
      if (active.current !== session) return;
      onStart();
      const spoken = stripOkiNoiseTags(browserSpeechText(event)).trim();
      if (!spoken) return;
      if (latest.current.value !== session.lastText) {
        // Keep any manual edit; neither final nor stale partial results get to overwrite it.
        cancel();
        return;
      }
      if (!session.spoken && session.phase === "recording" && session.timeout !== null) {
        window.clearTimeout(session.timeout);
        session.timeout = null;
      }
      session.spoken = true;
      const base = session.startingText.replace(/\s+$/u, "");
      const next = (base.trim() ? base + " " + spoken : spoken).slice(0, OKI_INPUT_MAX);
      if (session.lastText === next) return;
      session.lastText = next;
      latest.current.value = next;
      latest.current.onChange(next);
    };
    rec.onerror = ({ error }) => {
      if (error === "not-allowed") finish(session, "denied");
      else if (error === "no-speech") finish(session, "noSpeech");
      else finish(session, "unavailable");
    };
    rec.onend = () => {
      finish(session, !session.spoken && session.phase !== "processing" ? "unavailable" : null);
    };
    setNotice(null);
    setSecs(0);
    setPhase("starting");
    session.timeout = window.setTimeout(
      () => finish(session, "unavailable"),
      FIRST_RESULT_TIMEOUT_MS,
    );
    try {
      // Synchronous in the tap handler: the browser owns microphone permission and audio.
      rec.start();
    } catch {
      finish(session, "unavailable");
    }
    return true;
  }

  return { available, phase, secs, notice, tryStart, stop, cancel };
}
