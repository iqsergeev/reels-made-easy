import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";

type Recog = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function SpeechCtor(): (new () => Recog) | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { SpeechRecognition?: new () => Recog; webkitSpeechRecognition?: new () => Recog };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Кнопка диктовки ru-RU: живой текст в поле, без платных сервисов. Если браузер не умеет - не показываем. */
export function VoiceDictationButton({
  value,
  onChange,
  disabled,
  onListeningChange,
  compact,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  /** Идёт диктовка: панель не прячет микрофон, пока человек говорит. */
  onListeningChange?: (listening: boolean) => void;
  /** Кнопка в ряду поля ввода: 36px, без отступа снизу. */
  compact?: boolean;
}) {
  const t = useT();
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [denied, setDenied] = useState(false);
  const recRef = useRef<Recog | null>(null);
  const baseRef = useRef(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setSupported(Boolean(SpeechCtor()));
  }, []);

  useEffect(() => {
    if (!listening) baseRef.current = value;
  }, [value, listening]);

  const onListeningRef = useRef(onListeningChange);
  onListeningRef.current = onListeningChange;
  useEffect(() => {
    onListeningRef.current?.(listening);
  }, [listening]);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        /* already stopped */
      }
    };
  }, []);

  if (!supported) return null;

  function toggle() {
    if (disabled) return;
    if (listening) {
      try {
        recRef.current?.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
      return;
    }
    const Ctor = SpeechCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "ru-RU";
    rec.interimResults = true;
    rec.continuous = true;
    rec.onresult = (ev) => {
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        const row = ev.results[i];
        if (row) parts.push(row[0]?.transcript ?? "");
      }
      const spoken = parts.join(" ").replace(/\s+/g, " ").trim();
      const base = baseRef.current.trim();
      onChangeRef.current(base ? `${base} ${spoken}` : spoken);
    };
    rec.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") setDenied(true);
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setDenied(false);
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        data-testid="voice-mic"
        onClick={toggle}
        disabled={disabled}
        aria-pressed={listening}
        aria-label={listening ? t.chatFlow.voiceStop : t.chatFlow.voiceStart}
        className={`${compact ? "size-9" : "mb-0.5 size-10"} inline-flex items-center justify-center rounded-full transition-colors ${
          listening
            ? "bg-red-600 text-white"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
        } disabled:opacity-40`}
      >
        {listening ? <MicOff className="size-5" aria-hidden="true" /> : <Mic className="size-5" aria-hidden="true" />}
      </button>
      {denied && (
        <p className="absolute bottom-full right-0 z-20 mb-1 w-56 rounded-lg border border-border bg-background px-2 py-1.5 text-[12px] leading-snug text-foreground shadow-md">
          {t.chatFlow.voiceDenied}
        </p>
      )}
    </div>
  );
}
