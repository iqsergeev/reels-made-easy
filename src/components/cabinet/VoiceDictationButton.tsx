import { useEffect, useRef, useState } from "react";
import { COMPOSER_BTN } from "@/lib/composer-buttons";
import { Mic, MicOff } from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { emitJarvis, isJarvisBroadcasting, JARVIS_PROCESSING_MS } from "@/lib/jarvis-signal";

type Recog = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((ev: {
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

/**
 * Сброс диктовки при отправке сообщения. Поле очищается, но распознавание может прислать
 * запоздалый результат (interim/final после остановки) и вернуть текст в поле. Поэтому при отправке
 * прерываем запись, а все результаты, начатые до сброса, игнорируем.
 */
const dictationResets = new Set<() => void>();

/** Вызвать при отправке: остановить диктовку во всех полях и отбросить её запоздавшие результаты. */
export function cancelVoiceDictation() {
  for (const reset of [...dictationResets]) reset();
}

function SpeechCtor(): (new () => Recog) | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: new () => Recog;
    webkitSpeechRecognition?: new () => Recog;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * «Jarvis» (только админ): пока идёт диктовка, шлём фазу, громкость и хвост текста на страницу
 * «Работа агентов». У обычных пользователей isJarvisBroadcasting() = false - хук ничего не делает.
 * Громкость берём с микрофона через AnalyserNode только на компьютере; на телефоне второй доступ к
 * микрофону может мешать распознаванию, поэтому там громкость - всплески на каждом новом слове.
 */
function useJarvisVoice(
  listening: boolean,
  textRef: React.MutableRefObject<string>,
  bumpRef: React.MutableRefObject<number>,
) {
  const wasListening = useRef(false);
  useEffect(() => {
    if (!isJarvisBroadcasting()) return;
    if (!listening) {
      if (!wasListening.current) return;
      wasListening.current = false;
      emitJarvis({ phase: "processing", level: 0, text: textRef.current, source: "chat" });
      const t = setTimeout(
        () => emitJarvis({ phase: "idle", source: "chat" }),
        JARVIS_PROCESSING_MS,
      );
      return () => clearTimeout(t);
    }
    wasListening.current = true;
    let stopped = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    let buf: Uint8Array<ArrayBuffer> | null = null;
    let level = 0;
    const coarse =
      typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    if (!coarse && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((st) => {
          if (stopped) {
            st.getTracks().forEach((tr) => tr.stop());
            return;
          }
          stream = st;
          const Ctx =
            window.AudioContext ??
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!Ctx) return;
          ctx = new Ctx();
          analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          buf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
          ctx.createMediaStreamSource(st).connect(analyser);
        })
        .catch(() => {});
    }
    emitJarvis({ phase: "listening", level: 0, text: textRef.current, source: "chat" });
    const tick = setInterval(() => {
      let raw = 0;
      if (analyser && buf) {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = ((buf[i] ?? 128) - 128) / 128;
          sum += v * v;
        }
        raw = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      } else {
        raw = bumpRef.current;
        bumpRef.current *= 0.82;
      }
      level = level * 0.55 + raw * 0.45;
      emitJarvis({ phase: "listening", level, text: textRef.current, source: "chat" });
    }, 90);
    return () => {
      stopped = true;
      clearInterval(tick);
      stream?.getTracks().forEach((tr) => tr.stop());
      void ctx?.close().catch(() => {});
    };
  }, [listening, textRef, bumpRef]);
}

/** Кнопка диктовки ru-RU: живой текст в поле, без платных сервисов. Если браузер не умеет - не показываем. */
export function VoiceDictationButton({
  value,
  onChange,
  disabled,
  onListeningChange,
  compact,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  /** Идёт диктовка: панель не прячет микрофон, пока человек говорит. */
  onListeningChange?: (listening: boolean) => void;
  /** Кнопка в ряду поля ввода: 36px, без отступа снизу. */
  compact?: boolean;
  /** Доп. классы кнопки в ряду поля ввода (новый вид чата). */
  className?: string;
}) {
  const t = useT();
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [denied, setDenied] = useState(false);
  const recRef = useRef<Recog | null>(null);
  /** Номер сброса: растёт при каждой отправке, результаты старой записи отбрасываются. */
  const epochRef = useRef(0);
  const baseRef = useRef(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const jarvisTextRef = useRef("");
  const jarvisBumpRef = useRef(0);
  useJarvisVoice(listening, jarvisTextRef, jarvisBumpRef);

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
    const reset = () => {
      epochRef.current += 1;
      baseRef.current = "";
      const rec = recRef.current;
      recRef.current = null;
      if (!rec) return;
      try {
        if (rec.abort) rec.abort();
        else rec.stop();
      } catch {
        /* already stopped */
      }
      setListening(false);
    };
    dictationResets.add(reset);
    return () => {
      dictationResets.delete(reset);
      // Размонтирование (стартовый экран сменился рабочим чатом): поздние результаты этой записи не нужны.
      epochRef.current += 1;
      const rec = recRef.current;
      recRef.current = null;
      try {
        if (rec?.abort) rec.abort();
        else rec?.stop();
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
    const epoch = epochRef.current;
    const stale = () => epoch !== epochRef.current;
    rec.onresult = (ev) => {
      if (stale()) return;
      const parts: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        const row = ev.results[i];
        if (row) parts.push(row[0]?.transcript ?? "");
      }
      const spoken = parts.join(" ").replace(/\s+/g, " ").trim();
      const base = baseRef.current.trim();
      jarvisTextRef.current = spoken;
      jarvisBumpRef.current = 0.55 + Math.random() * 0.4;
      onChangeRef.current(base ? `${base} ${spoken}` : spoken);
    };
    rec.onerror = (ev) => {
      if (stale()) return;
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") setDenied(true);
      setListening(false);
    };
    rec.onend = () => {
      if (stale()) return;
      setListening(false);
    };
    recRef.current = rec;
    jarvisTextRef.current = "";
    setDenied(false);
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }

  return (
    <div className="relative flex shrink-0">
      <button
        type="button"
        data-testid="voice-mic"
        onClick={toggle}
        disabled={disabled}
        aria-pressed={listening}
        aria-label={listening ? t.chatFlow.voiceStop : t.chatFlow.voiceStart}
        className={
          compact
            ? `${COMPOSER_BTN} ${className ?? ""} ${listening ? "!bg-red-600 !text-white" : ""}`
            : `mb-0.5 size-10 inline-flex items-center justify-center rounded-full transition-colors ${
                listening
                  ? "bg-red-600 text-white"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              } disabled:opacity-40`
        }
      >
        {listening ? (
          <MicOff className={compact ? "size-4" : "size-5"} aria-hidden="true" />
        ) : (
          <Mic className={compact ? "size-4" : "size-5"} aria-hidden="true" />
        )}
      </button>
      {denied && (
        <p className="absolute bottom-full right-0 z-20 mb-1 w-56 rounded-lg border border-border bg-background px-2 py-1.5 text-[12px] leading-snug text-foreground shadow-md">
          {t.chatFlow.voiceDenied}
        </p>
      )}
    </div>
  );
}
