import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, Square, Volume2, VolumeX } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { getOkiVoiceStatus, transcribeOkiSpeech } from "@/lib/oki-voice.functions";
import { OKI_STT_MAX_SECONDS } from "@/lib/oki-voice";
import {
  forceNextOkiAutoplay,
  onOkiSpeechEnded,
  readAutoplay,
  speakOkiText,
  stopOkiSpeech,
  takeForceNextOkiAutoplay,
  unlockOkiAudio,
  wasOkiAutoplayHandled,
  writeAutoplay,
  type SpeakResult,
} from "@/lib/oki-voice-client";
import { cn } from "@/lib/utils";

type VoiceAvail = "unknown" | "off" | "on";

let cachedAvail: VoiceAvail = "unknown";
let inflight: Promise<VoiceAvail> | null = null;
const availListeners = new Set<(v: VoiceAvail) => void>();

function setCachedAvail(v: VoiceAvail) {
  cachedAvail = v;
  for (const fn of availListeners) fn(v);
}

/** Сброс кэша доступности - для тестов, чтобы следующий экран запросил статус заново. */
export function resetOkiVoiceAvailability() {
  cachedAvail = "unknown";
  inflight = null;
}

/** Один раз спрашиваем сервер, доступен ли голос OKI (без названия сервиса). */
export function useOkiVoiceAvailable(): boolean {
  const [avail, setAvail] = useState<VoiceAvail>(cachedAvail);
  useEffect(() => {
    availListeners.add(setAvail);
    if (!inflight) {
      inflight = getOkiVoiceStatus()
        .then((r) => (r?.available ? "on" : "off") as VoiceAvail)
        .catch(() => "off" as VoiceAvail)
        .then((v) => {
          setCachedAvail(v);
          return v;
        });
    } else {
      void inflight.then(setAvail);
    }
    return () => {
      availListeners.delete(setAvail);
    };
  }, []);
  return avail === "on";
}

function errorText(t: ReturnType<typeof useT>["okiVoice"], err: "unauthorized" | "limit" | "unavailable" | "empty" | "playback" | "audio"): string {
  if (err === "limit") return t.limit;
  if (err === "playback") return t.playback;
  if (err === "empty") return t.empty;
  return t.unavailable;
}

export function OkiSpeakButton({
  text,
  className,
  autoPlayToken,
}: {
  text: string;
  className?: string;
  /** Когда токен меняется и включено «Озвучивать», проигрываем новый ответ. */
  autoPlayToken?: string;
}) {
  const t = useT().okiVoice;
  const available = useOkiVoiceAvailable();
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const lastAuto = useRef<string>("");

  useEffect(() => {
    if (!available || !autoPlayToken || autoPlayToken === lastAuto.current) return;
    if (wasOkiAutoplayHandled(autoPlayToken)) {
      lastAuto.current = autoPlayToken;
      return;
    }
    const forced = takeForceNextOkiAutoplay();
    if (!forced && !readAutoplay()) return;
    lastAuto.current = autoPlayToken;
    void play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlayToken, available, text]);

  if (!available || !text.trim()) return null;

  async function play() {
    setErr(null);
    setBusy(true);
    setPlaying(true);
    onOkiSpeechEnded(() => {
      setPlaying(false);
      setBusy(false);
    });
    const res = await speakOkiText(text);
    setBusy(false);
    if (!res.ok) {
      setPlaying(false);
      onOkiSpeechEnded(null);
      setErr(errorText(t, res.error));
    }
  }

  function toggle() {
    void unlockOkiAudio();
    if (playing || busy) {
      stopOkiSpeech();
      setPlaying(false);
      setBusy(false);
      return;
    }
    void play();
  }

  return (
    <div className={cn("relative shrink-0", className)}>
      <button
        type="button"
        data-testid="oki-speak"
        onClick={toggle}
        aria-pressed={playing}
        aria-label={playing || busy ? t.stop : t.speak}
        className={cn(
          "inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
          (playing || busy) && "text-foreground",
        )}
      >
        {busy && !playing ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : playing ? (
          <VolumeX className="size-4" aria-hidden="true" />
        ) : (
          <Volume2 className="size-4" aria-hidden="true" />
        )}
      </button>
      {err && (
        <p className="absolute bottom-full right-0 z-20 mb-1 w-52 rounded-lg border border-border bg-background px-2 py-1.5 text-[12px] leading-snug text-foreground shadow-md">
          {err}
        </p>
      )}
    </div>
  );
}

export function OkiAutoplayToggle({ className }: { className?: string }) {
  const t = useT().okiVoice;
  const available = useOkiVoiceAvailable();
  const [on, setOn] = useState(false);
  useEffect(() => setOn(readAutoplay()), []);
  if (!available) return null;

  function toggle() {
    const next = !on;
    void unlockOkiAudio();
    writeAutoplay(next);
    setOn(next);
  }

  return (
    <label className={cn("flex min-h-10 min-w-0 cursor-pointer items-center gap-2 text-[13px] text-muted-foreground", className)}>
      <input
        type="checkbox"
        data-testid="oki-autoplay"
        checked={on}
        onChange={toggle}
        className="size-4 shrink-0 accent-foreground"
      />
      <span className="min-w-0 leading-snug">{t.autoplay}</span>
    </label>
  );
}

export function OkiTalkButton({
  disabled,
  onTranscript,
  className,
}: {
  disabled?: boolean;
  onTranscript: (text: string) => void;
  className?: string;
}) {
  const t = useT().okiVoice;
  const available = useOkiVoiceAvailable();
  const [phase, setPhase] = useState<"idle" | "recording" | "working">("idle");
  const [err, setErr] = useState<string | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      stopRecorder();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!available) return null;

  function stopRecorder() {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }
    try {
      if (recRef.current && recRef.current.state !== "inactive") recRef.current.stop();
    } catch {
      /* already stopped */
    }
    recRef.current = null;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  }

  async function start() {
    if (disabled || phase !== "idle") return;
    setErr(null);
    await unlockOkiAudio();
    if (!navigator.mediaDevices?.getUserMedia) {
      setErr(t.unavailable);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onerror = () => {
        setErr(t.unavailable);
        setPhase("idle");
        stopRecorder();
      };
      recRef.current = rec;
      rec.start();
      setPhase("recording");
      timerRef.current = window.setTimeout(() => {
        void finish();
      }, OKI_STT_MAX_SECONDS * 1000);
    } catch {
      setErr(t.micDenied);
      setPhase("idle");
    }
  }

  async function finish() {
    if (phase !== "recording" && !recRef.current) return;
    const rec = recRef.current;
    setPhase("working");
    const blob = await new Promise<Blob>((resolve) => {
      if (!rec || rec.state === "inactive") {
        resolve(new Blob(chunksRef.current));
        return;
      }
      rec.onstop = () => resolve(new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" }));
      try {
        rec.stop();
      } catch {
        resolve(new Blob(chunksRef.current));
      }
    });
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    recRef.current = null;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }
    if (blob.size < 200) {
      setPhase("idle");
      setErr(t.empty);
      return;
    }
    try {
      const buf = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < buf.length; i += chunk) {
        binary += String.fromCharCode(...buf.subarray(i, i + chunk));
      }
      const b64 = btoa(binary);
      const res = await transcribeOkiSpeech({ data: { audio: b64, mime: blob.type || "audio/webm" } });
      if (!res.ok) {
        setErr(errorText(t, res.error as "limit"));
        setPhase("idle");
        return;
      }
      setPhase("idle");
      forceNextOkiAutoplay();
      onTranscript(res.text);
    } catch {
      setErr(t.unavailable);
      setPhase("idle");
    }
  }

  const recording = phase === "recording";
  const working = phase === "working";

  return (
    <div className={cn("relative min-w-0", className)}>
      <button
        type="button"
        data-testid="oki-talk"
        disabled={disabled || working}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          void start();
        }}
        onPointerUp={() => {
          if (recording) void finish();
        }}
        onPointerCancel={() => {
          if (recording) void finish();
        }}
        onKeyDown={(e) => {
          if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            if (recording) void finish();
            else void start();
          }
        }}
        aria-pressed={recording}
        aria-label={recording ? t.talkStop : t.talk}
        className={cn(
          "inline-flex min-h-11 w-full min-w-0 cursor-pointer items-center justify-center gap-2 rounded-full border border-border px-4 text-[14px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
          recording ? "border-red-600 bg-red-600 text-white" : "bg-background text-foreground hover:bg-muted",
        )}
      >
        {working ? (
          <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
        ) : recording ? (
          <Square className="size-4 shrink-0" aria-hidden="true" />
        ) : (
          <Mic className="size-4 shrink-0" aria-hidden="true" />
        )}
        <span className="min-w-0 truncate">{working ? t.talkWorking : recording ? t.talkStop : t.talk}</span>
      </button>
      {err && (
        <p className="mt-1 text-[12px] leading-snug text-muted-foreground" data-testid="oki-talk-error">
          {err}
        </p>
      )}
    </div>
  );
}
