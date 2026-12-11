/**
 * Панель голосового разговора с OKI: как плашка звонка.
 * Открывается кнопкой «Поговорить с OKI». На сайт не завязана, пока человек сам не начнёт разговор
 * (кроме страницы предпросмотра).
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Check,
  ChevronRight,
  MessageCircle,
  Mic,
  MicOff,
  Phone,
  Ellipsis,
  Plus,
  Settings,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useT } from "@/lib/cabinet-i18n";
import { OKI_STT_MAX_SECONDS, isUsableUtterance } from "@/lib/oki-voice";
import {
  createMicAnalyser,
  hookTtsAnalyser,
  readAnalyserLevel,
  resumeAudioContext,
} from "@/lib/oki-voice-analyser";
import { askCabinetHelpMaybeVoice } from "@/lib/oki-voice-help-client";
import { okiBlockText } from "@/lib/oki-gate";
import { okiStartSfxRemainingMs } from "@/lib/oki-sfx";
import {
  cancelOkiVoice,
  getOkiAudioElement,
  getOkiVoiceEpoch,
  readAutoplay,
  readVoiceAutoplay,
  stopOkiSpeech,
  subscribeAutoplay,
  subscribeOkiSpeech,
  unlockOkiAudio,
  writeAutoplay,
} from "@/lib/oki-voice-client";
import { transcribeOkiSpeech } from "@/lib/oki-voice.functions";
import {
  appendOkiTurn,
  clearRecordingTurn,
  deliverOkiTranscript,
  acquireOkiVoiceMic,
  parkOkiVoiceMic,
  endOkiVoiceSession,
  gateOkiVoiceMic,
  finalizeRecordingTurn,
  getOkiVoiceSession,
  isOkiVoicePreview,
  applyOkiVoicePreview,
  setOkiCallState,
  setOkiMuted,
  setOkiVoiceLevel,
  subscribeOkiVoiceSession,
  setOkiVoiceSettingsOpen,
  toggleOkiTranscript,
  toggleOkiVoiceSettings,
  upsertRecordingTurn,
  type OkiCallState,
  type OkiVoiceTurn,
} from "@/lib/oki-voice-session";
import { stripOkiNoiseTags } from "@/lib/oki-noise-tags";
import {
  OKI_VOICES,
  okiVoiceById,
  readStoredOkiVoiceId,
  writeStoredOkiVoiceId,
} from "@/lib/oki-voices";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { okiLatencyMark, okiLatencyServer, okiLatencyStartTurn } from "@/lib/oki-latency";

const WAVE_BARS = 22;
/** Пауза после речи, по которой считаем, что человек договорил (дольше, чтобы не рубить фразу на вдохе). */
const SILENCE_MS = 1100;
/** Меньше такого звучания (сумма кадров громче порога) - это щелчок или вдох, а не фраза: не отправляем. */
const MIN_VOICED_MS = 400;

function streamAlive(stream: MediaStream | null): stream is MediaStream {
  if (!stream) return false;
  const tracks = stream.getAudioTracks();
  return tracks.length > 0 && tracks.some((t) => t.readyState === "live");
}
const MIN_SPEECH_MS = 550;

function useSession() {
  return useSyncExternalStore(subscribeOkiVoiceSession, getOkiVoiceSession, getOkiVoiceSession);
}

function usePrefersReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return reduce;
}

function levelFromRms(values: number[], current: number): number[] {
  const next = values.slice(1);
  next.push(current);
  return next;
}

function seedLevels(level: number): number[] {
  return Array.from({ length: WAVE_BARS }, (_, i) => {
    const t = i / (WAVE_BARS - 1);
    return Math.max(0, level * (0.15 + 0.85 * t * t));
  });
}

function smoothBlobPath(cx: number, cy: number, r: number, t: number, amp: number): string {
  const n = 8;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const wobble =
      amp *
      (Math.sin(t * 2.15 + a * 2) * 0.55 +
        Math.sin(t * 3.05 + a * 3 + 0.4) * 0.28 +
        Math.sin(t * 1.35 + a + 1.1) * 0.22);
    pts.push([cx + Math.cos(a) * r * (1 + wobble), cy + Math.sin(a) * r * (1 + wobble) * 1.04]);
  }
  let d = `M ${pts[0]![0].toFixed(2)} ${pts[0]![1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!;
    const p1 = pts[i]!;
    const p2 = pts[(i + 1) % n]!;
    const p3 = pts[(i + 2) % n]!;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2[0].toFixed(2)} ${p2[1].toFixed(2)}`;
  }
  return `${d} Z`;
}

function OkiCallAvatar({
  state,
  level,
  reduce,
  label,
}: {
  state: OkiCallState;
  level: number;
  reduce: boolean;
  label: string;
}) {
  const pathRef = useRef<SVGPathElement>(null);
  const eyeL = useRef<SVGEllipseElement>(null);
  const eyeR = useRef<SVGEllipseElement>(null);
  const levelRef = useRef(level);
  const stateRef = useRef(state);
  levelRef.current = level;
  stateRef.current = state;

  useEffect(() => {
    let raf = 0;
    const origin = performance.now();
    const tick = (now: number) => {
      const path = pathRef.current;
      if (!path) return;
      const st = stateRef.current;
      const lv = levelRef.current;
      const t = (now - origin) / 1000;
      const live = st === "listening" || st === "speaking";
      const amp = reduce
        ? 0.012
        : live
          ? 0.055 + Math.min(0.16, lv * 0.22)
          : st === "thinking"
            ? 0.03
            : 0.016;
      path.setAttribute("d", smoothBlobPath(16, 16.2, 13.2, t, amp));
      const eyeH = live && !reduce ? 3.1 + Math.min(1.6, lv * 2.2) : 3.2;
      const eyeW = live && !reduce ? 2.15 - Math.min(0.35, lv * 0.4) : 2.2;
      const eyeY = 15.1;
      if (eyeL.current && eyeR.current) {
        eyeL.current.setAttribute("ry", eyeH.toFixed(2));
        eyeR.current.setAttribute("ry", eyeH.toFixed(2));
        eyeL.current.setAttribute("rx", eyeW.toFixed(2));
        eyeR.current.setAttribute("rx", eyeW.toFixed(2));
        eyeL.current.setAttribute("cy", eyeY.toFixed(2));
        eyeR.current.setAttribute("cy", eyeY.toFixed(2));
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [reduce]);

  return (
    <div
      className="relative size-11 shrink-0"
      data-testid="oki-voice-avatar"
      data-state={state}
      aria-label={label}
    >
      <svg
        viewBox="0 0 32 32"
        width={44}
        height={44}
        className="size-11"
        aria-hidden="true"
        data-testid="oki-voice-blob"
      >
        <path
          ref={pathRef}
          d={smoothBlobPath(16, 16.2, 13.2, 0, reduce ? 0.01 : 0.02)}
          fill="#fff"
        />
        <ellipse ref={eyeL} cx="12.2" cy="15.1" rx="2.2" ry="3.2" fill="#111" />
        <ellipse ref={eyeR} cx="19.8" cy="15.1" rx="2.2" ry="3.2" fill="#111" />
      </svg>
    </div>
  );
}

function OkiCallWave({
  levels,
  state,
  reduce,
}: {
  levels: number[];
  state: OkiCallState;
  reduce: boolean;
}) {
  const idle = state === "idle" || state === "thinking";
  return (
    <div
      className="flex h-8 min-w-0 flex-1 items-center justify-start gap-[2px] overflow-hidden px-1"
      data-testid="oki-voice-wave"
      aria-hidden="true"
    >
      {levels.map((v, i) => {
        const h = idle ? Math.min(v, 0.06) : Math.max(0.06, reduce ? Math.min(v, 0.45) : v);
        const px = idle ? 2 : Math.round(2 + h * 22);
        return (
          <span
            key={i}
            className="block w-[3px] shrink-0 rounded-full bg-[#8e8e93]"
            style={{
              height: `${px}px`,
              opacity: idle ? 0.55 : 0.65 + h * 0.35,
              transition: reduce ? "none" : "height 70ms linear, opacity 70ms linear",
            }}
          />
        );
      })}
    </div>
  );
}

function RoundBtn({
  label,
  pressed,
  expanded,
  onClick,
  danger,
  inverted,
  testId,
  children,
}: {
  label: string;
  pressed?: boolean;
  expanded?: boolean;
  onClick: () => void;
  danger?: boolean;
  /** Выключенное состояние переключателя: светлая кнопка, видно издалека. */
  inverted?: boolean;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-pressed={pressed}
      {...(expanded !== undefined ? { "aria-expanded": expanded } : {})}
      onClick={onClick}
      className={cn(
        "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-white transition-colors",
        danger
          ? "bg-[#e23b3b] hover:bg-[#d13232]"
          : inverted
            ? "bg-white text-black hover:bg-white/90"
            : "bg-white/10 hover:bg-white/16",
        pressed && !danger && !inverted && "bg-white/22",
      )}
    >
      {children}
    </button>
  );
}

function TranscriptList({
  turns,
  recordingLabel,
}: {
  turns: OkiVoiceTurn[];
  recordingLabel: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Прокручиваем только саму расшифровку: scrollIntoView прокручивал и ленту стартового экрана,
    // и логотип «xReels.» уезжал под панель OKI.
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [turns]);
  return (
    <div
      ref={listRef}
      className="max-h-[17rem] min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain px-3 pb-3 pt-3 [mask-image:linear-gradient(to_bottom,transparent_0,black_1.25rem)] [-webkit-mask-image:linear-gradient(to_bottom,transparent_0,black_1.25rem)]"
      data-testid="oki-voice-transcript"
    >
      <div className="flex min-w-0 flex-col gap-2">
        {turns.map((turn) => (
          <div
            key={turn.id}
            data-testid={
              turn.recording
                ? "oki-voice-recording"
                : turn.role === "user"
                  ? "oki-voice-turn-user"
                  : "oki-voice-turn-oki"
            }
            className={cn(
              "max-w-[85%] rounded-2xl px-3 py-2 text-[14px] leading-snug text-white",
              turn.role === "user"
                ? "ml-auto rounded-br-md bg-white/16"
                : "mr-auto rounded-bl-md bg-white/10",
              turn.recording && "italic text-white/70",
            )}
          >
            {turn.recording ? recordingLabel : turn.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result ?? "");
      const i = s.indexOf(",");
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    reader.onerror = () => reject(new Error("read"));
    reader.readAsDataURL(blob);
  });
}

function useVoiceCallEngine() {
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const micAnalyserRef = useRef<ReturnType<typeof createMicAnalyser>>(null);
  const timerRef = useRef(0);
  const speechAtRef = useRef(0);
  /** Сколько миллисекунд в текущей записи было громче порога, и время прошлого кадра. */
  const voicedMsRef = useRef(0);
  const lastTickRef = useRef(0);
  const silentAtRef = useRef(0);
  const rafRef = useRef(0);
  const finishingRef = useRef(false);
  /** Запуск микрофона уже идёт (ждём поток): второй параллельный запуск не нужен. */
  const startingRef = useRef(false);
  /** Номер запуска: растёт при остановке микрофона и размонтировании, устаревший запуск отбрасывается. */
  const startGenRef = useRef(0);
  const mountedRef = useRef(true);
  const session = useSession();

  /** OKI выключили во время запуска микрофона: поток, который придёт позже, сразу гасим. */
  useEffect(() => {
    if (!session.open) {
      startGenRef.current += 1;
      startingRef.current = false;
    }
  }, [session.open]);

  useEffect(() => {
    return subscribeOkiSpeech(({ playing, text }) => {
      const cur = getOkiVoiceSession();
      if (!cur.open) return;
      if (playing) {
        appendOkiTurn(text);
        setOkiCallState("speaking");
        return;
      }
      if (cur.state === "speaking") setOkiCallState(cur.muted ? "idle" : "idle");
    });
  }, []);

  /** keepStream - конец фразы: запись останавливаем, а поток микрофона оставляем для следующей фразы. */
  const stopMic = (keepStream = false) => {
    if (!keepStream) {
      startGenRef.current += 1;
      startingRef.current = false;
    }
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
    if (keepStream && streamAlive(streamRef.current)) return;
    micAnalyserRef.current?.stop();
    micAnalyserRef.current = null;
    // Поток не закрываем: дорожки глушим и держим, чтобы следующее включение не спрашивало микрофон снова.
    parkOkiVoiceMic(streamRef.current);
    streamRef.current = null;
  };

  const finish = async (send: boolean) => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    const epoch = getOkiVoiceEpoch();
    /** Отбой пришёл, пока ждали распознавание или ответ: дальше не идём, ничего не озвучиваем. */
    const hungUp = () => getOkiVoiceEpoch() !== epoch;
    const rec = recRef.current;
    const chunks = chunksRef.current;
    // Сначала останавливаем запись и ждём последний кусок, и только потом гасим микрофон:
    // иначе запись успевает закончиться до подписки на onstop и уходит пустой.
    recRef.current = null;
    const blobReady = new Promise<Blob>((resolve) => {
      const type = rec?.mimeType || "audio/webm";
      if (!rec || rec.state === "inactive") {
        resolve(new Blob(chunks, { type }));
        return;
      }
      rec.onstop = () => resolve(new Blob(chunks, { type }));
      try {
        rec.stop();
      } catch {
        resolve(new Blob(chunks, { type }));
      }
    });
    // Конец фразы при включённом OKI: микрофон не отпускаем, следующая фраза пишется сразу.
    stopMic(send && getOkiVoiceSession().open);
    clearRecordingTurn();
    setOkiVoiceLevel(0);
    if (!send) {
      finishingRef.current = false;
      if (getOkiVoiceSession().open) setOkiCallState("idle");
      return;
    }
    setOkiCallState("thinking");
    const blob = await blobReady;
    if (hungUp()) {
      finishingRef.current = false;
      return;
    }
    okiLatencyMark("recorder_stopped");
    if (blob.size < 200) {
      finishingRef.current = false;
      if (getOkiVoiceSession().open && !getOkiVoiceSession().muted) setOkiCallState("idle");
      else setOkiCallState("idle");
      return;
    }
    try {
      const b64 = await blobToBase64(blob);
      okiLatencyMark("audio_encoded");
      const res = await transcribeOkiSpeech({
        data: { audio: b64, mime: blob.type || "audio/webm" },
      });
      if (hungUp()) {
        clearRecordingTurn();
        finishingRef.current = false;
        return;
      }
      okiLatencyMark("stt_done");
      if (res.ok) okiLatencyServer(res.timing);
      // Шумовые пометки («[щелчки]», «[музыка]», «(кашель)») убираем: пустая после очистки реплика не показывается и не уходит модели.
      const heard = res.ok ? stripOkiNoiseTags(res.text) : "";
      // Обрывок («А?», «Ак.») - не реплика: не показываем, не отвечаем, слушаем дальше.
      if (!heard || !isUsableUtterance(heard)) {
        clearRecordingTurn();
        finishingRef.current = false;
        if (getOkiVoiceSession().open) setOkiCallState("idle");
        return;
      }
      finalizeRecordingTurn(heard);
      const source = getOkiVoiceSession().source;
      if (source === "unpack") {
        deliverOkiTranscript(heard);
      } else {
        // Голосовой вопрос в разговоре всегда идёт быстрым голосовым потоком (короткий ответ, первая фраза сразу в озвучку).
        // Раньше при выключенном динамике он шёл обычным путём с медленной моделью.
        const spoken = readVoiceAutoplay();
        const token = `voice-${Date.now()}`;
        try {
          const help = await askCabinetHelpMaybeVoice({
            question: heard,
            context: { section: "chat" },
            voice: true,
            speak: spoken,
            autoPlayToken: token,
          });
          if (hungUp()) {
            finishingRef.current = false;
            return;
          }
          if (help.ok) {
            const answer = help.answer;
            const speech = answer.kind === "cards" ? answer.summary : answer.text;
            if (!spoken && speech.trim()) appendOkiTurn(speech);
            if (answer.kind !== "text" || help.intent === "hooks") {
              deliverOkiTranscript(heard);
            }
          } else if (help.blocked && !spoken) {
            // Заглушка без звука: текст карточки виден в разговоре (со звуком его произносит askCabinetHelpMaybeVoice).
            appendOkiTurn(
              okiBlockText(
                help.blocked,
                /[a-z]/i.test(heard) && !/[а-яё]/i.test(heard) ? "en" : "ru",
              ),
            );
          }
        } catch {
          /* разговор остаётся в панели */
        }
      }
    } catch {
      /* ответ не получился - остаёмся в разговоре */
    }
    finishingRef.current = false;
    if (getOkiVoiceSession().open && getOkiVoiceSession().state === "thinking")
      setOkiCallState("idle");
  };

  /** Микрофон выключен кнопкой: запись и поток гасим, начатую фразу выбрасываем, на распознавание ничего не уходит. */
  const discardRecording = () => {
    if (!recRef.current && !streamRef.current && !timerRef.current) return;
    stopMic(false);
    clearRecordingTurn();
    setOkiVoiceLevel(0);
  };

  const start = async () => {
    if (isOkiVoicePreview()) return;
    const cur = getOkiVoiceSession();
    if (!cur.open || cur.muted || cur.state === "thinking" || cur.state === "speaking") return;
    // «Слушает», но записи нет (движок пересоздан) - запускаем заново, иначе OKI молча не слышит.
    if (cur.state === "listening" && recRef.current && recRef.current.state === "recording") return;
    if (finishingRef.current || startingRef.current) return;
    startingRef.current = true;
    const gen = ++startGenRef.current;
    // Разблокировка звука для iOS идёт фоном и не задерживает микрофон.
    void unlockOkiAudio();
    void resumeAudioContext();
    if (!streamAlive(streamRef.current) && !navigator.mediaDevices?.getUserMedia) {
      startingRef.current = false;
      return;
    }
    try {
      let stream = streamRef.current;
      if (!streamAlive(stream)) {
        stream = await acquireOkiVoiceMic();
      }
      const now = getOkiVoiceSession();
      if (gen !== startGenRef.current || !now.open || now.muted) {
        if (stream !== streamRef.current) parkOkiVoiceMic(stream);
        if (gen === startGenRef.current) startingRef.current = false;
        return;
      }
      if (stream !== streamRef.current) {
        if (streamRef.current && streamRef.current !== stream) streamRef.current.getTracks().forEach((tr) => tr.stop());
        micAnalyserRef.current?.stop();
        streamRef.current = stream;
        // Пока звучит стартовый «пип-пип», микрофон OKI выключен: сигнал не попадёт в распознавание.
        gateOkiVoiceMic(stream, okiStartSfxRemainingMs());
        micAnalyserRef.current = createMicAnalyser(stream);
      } else if (!micAnalyserRef.current) {
        micAnalyserRef.current = createMicAnalyser(stream);
      }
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
      recRef.current = rec;
      rec.start();
      speechAtRef.current = 0;
      silentAtRef.current = 0;
      voicedMsRef.current = 0;
      lastTickRef.current = 0;
      upsertRecordingTurn();
      setOkiCallState("listening");
      startingRef.current = false;
      timerRef.current = window.setTimeout(() => {
        void finish(true);
      }, OKI_STT_MAX_SECONDS * 1000);
    } catch {
      if (gen === startGenRef.current) startingRef.current = false;
      setOkiCallState("idle");
    }
  };

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (isOkiVoicePreview()) return;
    // Сессия закрылась любым путём (кнопка, меню, уход со страницы): озвучка и запросы разговора обрываются.
    if (wasOpenRef.current && !session.open) cancelOkiVoice();
    wasOpenRef.current = session.open;
    if (!session.open) {
      stopMic();
      setOkiVoiceLevel(0);
      return;
    }
    // Микрофон выключен: ничего не слушаем и не отправляем, пока его не включат снова.
    if (session.muted) {
      discardRecording();
      return;
    }
    if (session.state === "speaking" || session.state === "thinking") return;
    if (!session.muted && (session.state === "idle" || session.state === "listening")) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.open, session.muted, session.state]);

  useEffect(() => {
    if (!session.open || isOkiVoicePreview()) return;
    const tick = () => {
      const cur = getOkiVoiceSession();
      if (!cur.open) return;
      let level = 0;
      if (cur.state === "listening" && micAnalyserRef.current) {
        level = readAnalyserLevel(micAnalyserRef.current.analyser);
        const now = performance.now();
        const dt = lastTickRef.current ? Math.min(100, now - lastTickRef.current) : 0;
        lastTickRef.current = now;
        if (level > 0.12) {
          if (!speechAtRef.current) speechAtRef.current = now;
          silentAtRef.current = 0;
          voicedMsRef.current += dt;
        } else if (speechAtRef.current && now - speechAtRef.current > MIN_SPEECH_MS) {
          if (!silentAtRef.current) silentAtRef.current = now;
          if (now - silentAtRef.current > SILENCE_MS) {
            // Слишком коротко для фразы: выбрасываем запись и слушаем дальше, на распознавание ничего не уходит.
            if (voicedMsRef.current < MIN_VOICED_MS) {
              void finish(false);
              return;
            }
            okiLatencyStartTurn(silentAtRef.current);
            okiLatencyMark("silence_detected");
            void finish(true);
            return;
          }
        }
      } else if (cur.state === "speaking") {
        const el = getOkiAudioElement();
        const analyser = hookTtsAnalyser(el);
        if (analyser) level = readAnalyserLevel(analyser);
        else level = 0.45;
      }
      setOkiVoiceLevel(level);
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.open, session.state]);

  useEffect(() => {
    // StrictMode в разработке монтирует, размонтирует и снова монтирует: отложенная проверка
    // отличает настоящий уход панели от пробного размонтирования.
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.setTimeout(() => {
        if (mountedRef.current) return;
        stopMic();
        if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    hangup: () => {
      // Сначала отбой: обрывает озвучку и запросы в полёте и гасит всё, что стартовало раньше.
      cancelOkiVoice();
      void finish(false);
      endOkiVoiceSession();
    },
    // Кнопка микрофона - чистый переключатель: выключил - OKI не слышит, включил - снова слушает.
    // Разговор не завершается и озвучка ответа не прерывается.
    toggleMic: () => {
      const cur = getOkiVoiceSession();
      if (!cur.muted) discardRecording();
      setOkiMuted(!cur.muted);
    },
  };
}

/** Событие «Новый чат» из меню «⋯»: его слушает чат OKI и начинает новый чат так же, как кнопка «Новый чат». */
export const OKI_NEW_CHAT_EVENT = "oki-new-chat";
/** Слот в шапке чата, куда встаёт кнопка «⋯». */
export const OKI_VOICE_MENU_SLOT_ID = "oki-voice-menu-slot";

/**
 * Меню «⋯» в шапке чата (раньше - шестерёнка в панели): выбор голоса, звук ответов, «Новый чат».
 * Кнопка видна, пока открыта панель разговора. Если в шапке нет слота (другой экран), кнопка рисуется
 * запасным вариантом справа сверху под строкой аккаунта, чтобы настройки оставались доступны.
 */
/** Меню настроек разговора. inline (1.385) - кнопка-шестерёнка прямо в панели OKI, рядом с микрофоном. */
function OkiVoiceHeaderMenu({ inline = false }: { inline?: boolean } = {}) {
  const t = useT().okiVoice;
  const newChatLabel = useT().assistantChat.newChat;
  const { lang } = useLang();
  const session = useSession();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [voicesOpen, setVoicesOpen] = useState(false);
  const [voiceId, setVoiceId] = useState(readStoredOkiVoiceId);
  const [autoplay, setAutoplay] = useState(false);
  const [fallbackTop, setFallbackTop] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const open = session.settingsOpen;

  useLayoutEffect(() => {
    if (!session.open) return;
    const sync = () => setSlot(document.getElementById(OKI_VOICE_MENU_SLOT_ID));
    sync();
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(sync) : null;
    mo?.observe(document.body, { childList: true, subtree: true });
    return () => mo?.disconnect();
  }, [session.open]);

  useEffect(() => {
    const sync = () => setAutoplay(readVoiceAutoplay());
    sync();
    return subscribeAutoplay(sync);
  }, []);

  useEffect(() => {
    if (!open) setVoicesOpen(false);
  }, [open]);

  // Разговор закончился с открытым меню: при следующем включении меню закрыто.
  useEffect(() => {
    if (!session.open && open) setOkiVoiceSettingsOpen(false);
  }, [session.open, open]);

  // Запасное место кнопки: справа под строкой аккаунта.
  useLayoutEffect(() => {
    if (inline || slot || !session.open) return;
    const place = () => {
      const account = document.querySelector<HTMLElement>("[data-testid=chat-account-bar]");
      const bottom =
        account && account.getBoundingClientRect().height > 0
          ? account.getBoundingClientRect().bottom
          : 8;
      setFallbackTop(Math.round(bottom + 8));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [slot, session.open]);

  // Закрытие по нажатию снаружи и по Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (wrapRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOkiVoiceSettingsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOkiVoiceSettingsOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!session.open) return null;
  const current = okiVoiceById(voiceId);
  const label = open ? t.settingsHide : t.settingsShow;
  const row =
    "flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-[14px] text-white hover:bg-white/8";

  const button = (
    <div ref={wrapRef} className="relative flex shrink-0 items-center">
      <button
        ref={btnRef}
        type="button"
        data-testid="oki-voice-menu-btn"
        aria-label={inline ? (lang === "en" ? "Settings" : "Настройки") : t.settingsShow}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        onClick={() => toggleOkiVoiceSettings()}
        className={cn(
          "group/oki-menu relative inline-flex cursor-pointer items-center justify-center rounded-full transition-colors",
          inline
            ? cn("size-11 text-white hover:bg-white/16", open ? "bg-white/22" : "bg-white/10")
            : "size-10",
          inline
            ? ""
            : slot
              ? "text-muted-foreground hover:bg-[var(--chat-btn)] hover:text-foreground"
              : "bg-[#1c1c1e] text-white shadow-[0_8px_24px_rgba(0,0,0,0.4)] hover:bg-[#262628]",
          open && (slot ? "bg-[var(--chat-btn)] text-foreground" : "bg-[#2e2e30]"),
        )}
      >
        {inline ? (
          <Settings className="size-[18px]" aria-hidden="true" />
        ) : (
          <Ellipsis className="size-5" aria-hidden="true" />
        )}
        {/* Подсказка при наведении и фокусе (на телефоне достаточно aria-label). В панели (шестерёнка) не рисуем: слева она ложилась на микрофон. */}
        {!inline && (
          <span
            role="tooltip"
            data-testid="oki-voice-menu-tip"
            className="pointer-events-none absolute right-full top-1/2 z-[130] mr-1.5 hidden -translate-y-1/2 whitespace-nowrap rounded-lg bg-black px-2.5 py-1 text-[12px] leading-tight text-white shadow-lg group-hover/oki-menu:block group-focus-visible/oki-menu:block"
          >
            {label}
          </span>
        )}
      </button>
    </div>
  );

  const menu = open
    ? createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={t.settingsShow}
          data-testid="oki-voice-settings"
          className="fixed right-3 z-[125] w-[min(284px,calc(100vw-24px))] rounded-[18px] border border-white/10 bg-[#232325] p-1.5 text-white shadow-[0_16px_40px_rgba(0,0,0,0.55)]"
          style={{ top: "var(--oki-menu-top, 120px)" }}
        >
          <div className="px-3 pb-0.5 pt-2 text-[13px] font-semibold text-[#e6e6e6]">
            {t.settingsShow}
          </div>
          <button
            type="button"
            role="menuitem"
            data-testid="oki-voice-menu-voice"
            aria-expanded={voicesOpen}
            onClick={() => setVoicesOpen((v) => !v)}
            className={cn(row, "bg-white/[0.07]")}
          >
            <Settings className="size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{t.menuVoice}</span>
            <span className="shrink-0 text-[13px] text-white/60">{current.name[lang]}</span>
            <ChevronRight
              className={cn(
                "size-4 shrink-0 text-white/50 transition-transform",
                voicesOpen && "rotate-90",
              )}
              aria-hidden="true"
            />
          </button>
          {voicesOpen && (
            <ul
              className="mb-1 ml-3 mt-1 flex min-w-0 flex-col gap-0.5 border-l border-white/10 pl-2"
              data-testid="oki-voice-menu-voice-list"
            >
              {OKI_VOICES.map((v) => {
                const selected = v.id === current.id;
                return (
                  <li key={v.id}>
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      data-testid="oki-voice-menu-voice-option"
                      onClick={() => {
                        writeStoredOkiVoiceId(v.id);
                        setVoiceId(v.id);
                      }}
                      className={cn(row, "min-h-10")}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {v.name[lang]} <span className="text-white/50">- {v.hint[lang]}</span>
                      </span>
                      {selected && <Check className="size-4 shrink-0" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={autoplay}
            data-testid="oki-voice-menu-sound"
            onClick={() => {
              const next = !autoplay;
              void unlockOkiAudio();
              writeAutoplay(next);
              setAutoplay(next);
              if (!next) stopOkiSpeech();
            }}
            className={row}
          >
            {autoplay ? (
              <Volume2 className="size-4 shrink-0" aria-hidden="true" />
            ) : (
              <VolumeX className="size-4 shrink-0" aria-hidden="true" />
            )}
            <span className="min-w-0 flex-1 truncate">
              {autoplay ? t.menuSoundOff : t.menuSoundOn}
            </span>
          </button>
          <div className="mx-2 my-1 h-px bg-white/8" role="separator" />
          <button
            type="button"
            role="menuitem"
            data-testid="oki-voice-menu-new-chat"
            onClick={() => {
              setOkiVoiceSettingsOpen(false);
              window.dispatchEvent(new CustomEvent(OKI_NEW_CHAT_EVENT));
            }}
            className={row}
          >
            <span className="min-w-0 flex-1 truncate">{newChatLabel}</span>
            <Plus className="size-4 shrink-0 text-white/60" aria-hidden="true" />
          </button>
        </div>,
        document.body,
      )
    : null;

  if (inline)
    return (
      <>
        {button}
        {menu}
      </>
    );
  return (
    <>
      {slot
        ? createPortal(button, slot)
        : createPortal(
            <div
              className="fixed right-3 z-[95]"
              style={{ top: fallbackTop ?? 64 }}
              data-testid="oki-voice-menu-fallback"
            >
              {button}
            </div>,
            document.body,
          )}
      {menu}
    </>
  );
}

/** Ставит меню под кнопку «⋯», но не выше низа панели разговора, чтобы не закрывать её кнопки. */
function useOkiMenuPlacement(open: boolean) {
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const btn = document.querySelector<HTMLElement>("[data-testid=oki-voice-menu-btn]");
      const menu = document.querySelector<HTMLElement>("[data-testid=oki-voice-settings]");
      if (!btn || !menu) return;
      const b = btn.getBoundingClientRect();
      const panel = document.querySelector<HTMLElement>("[data-testid=oki-voice-bar]");
      const below = panel ? panel.getBoundingClientRect().bottom + 8 : b.bottom + 8;
      const top = Math.max(b.bottom + 8, below);
      menu.style.setProperty("--oki-menu-top", `${Math.round(top)}px`);
      // Меню выравниваем по правому краю кнопки, но не выпускаем за края экрана.
      const mw = menu.getBoundingClientRect().width;
      const right = Math.min(
        Math.max(8, window.innerWidth - b.right),
        Math.max(8, window.innerWidth - mw - 8),
      );
      menu.style.right = `${Math.round(right)}px`;
    };
    place();
    const raf = window.requestAnimationFrame(place);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const panel = document.querySelector<HTMLElement>("[data-testid=oki-voice-bar]");
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(place) : null;
    if (panel) ro?.observe(panel);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      ro?.disconnect();
    };
  }, [open]);
}

function CallBarInner({ docked }: { docked: boolean }) {
  const t = useT().okiVoice;
  const session = useSession();
  const reduce = usePrefersReducedMotion();
  const { hangup, toggleMic } = useVoiceCallEngine();
  const [levels, setLevels] = useState(() => seedLevels(0));
  const levelsRef = useRef(levels);
  const [leaving, setLeaving] = useState(false);
  const hangupTimerRef = useRef(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Панель OKI - накладка поверх содержимого: стоит сразу под строкой аккаунта чата (шапка «Чата»), а не поверх неё.
  // Она ничего не сдвигает и не меняет размеров у элементов под ней: ни при открытии, ни при росте, ни при закрытии.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const rootEl = rootRef.current;
    if (!session.open || !panel || !rootEl) return;
    const update = () => {
      const slot = document.getElementById("oki-voice-bar-slot");
      const column = slot?.parentElement ?? null;
      const base = column ? column.getBoundingClientRect().top : 0;
      const account = document.querySelector<HTMLElement>("[data-testid=chat-account-bar]");
      const newChat = document.querySelector<HTMLElement>("[data-testid=assistant-new-chat]");
      let headerBottom: number | null = null;
      if (account && account.getBoundingClientRect().height > 0)
        headerBottom = account.getBoundingClientRect().bottom;
      if (newChat && newChat.getBoundingClientRect().height > 0) {
        headerBottom = Math.max(headerBottom ?? -Infinity, newChat.getBoundingClientRect().bottom);
      } // Строка шапки чата с кнопкой «⋯» (есть и на пустом чате, пока идёт разговор): панель встаёт под ней.
      const headerRow = document.querySelector<HTMLElement>("[data-testid=assistant-header]");
      if (headerRow && headerRow.getBoundingClientRect().height > 0) {
        headerBottom = Math.max(
          headerBottom ?? -Infinity,
          headerRow.getBoundingClientRect().bottom,
        );
      }
      if (headerBottom !== null) {
        rootEl.style.top = `${Math.max(0, Math.round(headerBottom - base))}px`;
      } else {
        rootEl.style.removeProperty("top");
      }
      // Сколько места сверху ленты занимает панель: стартовый экран чата («OKI») опускается под неё и не перекрывается.
      const feed = document.querySelector<HTMLElement>("[data-testid=assistant-feed]");
      if (feed) {
        const space = Math.max(
          0,
          Math.round(panel.getBoundingClientRect().bottom - feed.getBoundingClientRect().top + 8),
        );
        document.documentElement.style.setProperty("--oki-bar-space", `${space}px`);
      }
    };
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(panel);
    const account = document.querySelector<HTMLElement>("[data-testid=chat-account-bar]");
    if (account) ro?.observe(account);
    window.addEventListener("resize", update);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", update);
      rootEl.style.removeProperty("top");
      document.documentElement.style.removeProperty("--oki-bar-space");
    };
  }, [session.open, session.transcriptOpen, session.settingsOpen]);
  // Пока панель открыта, под ней замирает всё, что двигается (подсказка-печатная машинка, свечение, переходы размеров):
  // страница держит метку, стили гасят анимации и переходы в рабочей области.
  useLayoutEffect(() => {
    if (!session.open) return;
    const docRoot = document.documentElement;
    docRoot.setAttribute("data-oki-voice-open", "true");
    return () => docRoot.removeAttribute("data-oki-voice-open");
  }, [session.open]);
  // Новое включение OKI: сбрасываем анимацию ухода от прошлого «Завершить», иначе панель
  // остаётся прозрачной (leaving так и оставался true) и кажется, что OKI сам выключился.
  // useLayoutEffect: сброс до отрисовки, чтобы панель не мелькала прозрачной.
  useLayoutEffect(() => {
    if (!session.open) return;
    if (hangupTimerRef.current) {
      window.clearTimeout(hangupTimerRef.current);
      hangupTimerRef.current = 0;
    }
    setLeaving(false);
  }, [session.open]);

  useEffect(() => {
    const next = levelFromRms(levelsRef.current, session.level);
    levelsRef.current = next;
    setLevels(next);
  }, [session.level]);

  useEffect(() => {
    if (session.state === "idle" || session.state === "thinking") {
      const next = seedLevels(0);
      levelsRef.current = next;
      setLevels(next);
    }
  }, [session.state]);

  const label =
    session.state === "listening"
      ? t.listening
      : session.state === "speaking"
        ? t.speaking
        : session.state === "thinking"
          ? t.thinking
          : t.call;
  const muted = session.muted;

  const requestHangup = () => {
    if (leaving) return;
    // Звук и запросы гасим сразу по нажатию, не дожидаясь анимации ухода панели.
    cancelOkiVoice();
    if (reduce) {
      hangup();
      return;
    }
    setLeaving(true);
    hangupTimerRef.current = window.setTimeout(() => {
      hangupTimerRef.current = 0;
      hangup();
    }, 200);
  };

  useOkiMenuPlacement(session.settingsOpen && !leaving);

  if (!session.open) return null;

  return (
    <>
      <div
        className={cn(
          // Без overflow-x-hidden: он превращает overflow-y в auto, и тень панели обрезается ровной горизонтальной линией.
          "pointer-events-none z-[90] flex w-full min-w-0 justify-center px-2",
          docked
            ? // В слоте колонки (уже под шапкой): не занимает поток, лента остаётся на месте.
              "absolute inset-x-0 top-0 pb-2 pt-2 lg:pt-[max(0.5rem,env(safe-area-inset-top))]"
            : // Запасной режим вне кабинета: под безопасной зоной, без наезда на край.
              "fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] ",
        )}
        ref={rootRef}
        data-testid="oki-voice-bar-root"
        data-docked={docked ? "true" : "false"}
      >
        <div
          className={cn(
            "pointer-events-auto flex w-full min-w-0 max-h-[min(24rem,calc(100%-0.5rem))] max-w-[min(36rem,100%)] flex-col overflow-hidden rounded-[28px] border border-white/10 bg-[#1c1c1e] text-white shadow-[0_12px_40px_rgba(0,0,0,0.45)]",
            // Анимация только на уход: при повторном включении панель появляется сразу, без проявления из прозрачности.
            !reduce && leaving && "transition-[transform,opacity] duration-200 ease-in",
            leaving && "scale-75 opacity-0",
          )}
          style={{ transformOrigin: "center" }}
          ref={panelRef}
          data-testid="oki-voice-bar"
          data-state={session.state}
          data-leaving={leaving ? "true" : "false"}
          role="region"
          aria-label={label}
        >
          <div
            className="flex min-h-[4.25rem] min-w-0 items-center gap-1.5 px-2.5 py-2 sm:gap-2 sm:px-3"
            data-testid="oki-voice-row"
          >
            <OkiCallAvatar
              state={session.state}
              level={session.level}
              reduce={reduce}
              label={label}
            />
            <OkiCallWave levels={levels} state={session.state} reduce={reduce} />
            <div className="flex shrink-0 items-center gap-2">
              <RoundBtn
                testId="oki-voice-mic"
                label={muted ? t.micUnmute : t.micMute}
                pressed={muted}
                inverted={muted}
                onClick={() => toggleMic()}
              >
                {muted ? (
                  <MicOff className="size-[18px]" aria-hidden="true" />
                ) : (
                  <Mic className="size-[18px]" aria-hidden="true" />
                )}
              </RoundBtn>
              {/* Настройки разговора - шестерёнка в самой панели (раньше «⋯» в отдельной строке над чатом). */}
              <OkiVoiceHeaderMenu inline />
              <RoundBtn
                testId="oki-voice-chat"
                label={session.transcriptOpen ? t.transcriptHide : t.transcriptShow}
                pressed={session.transcriptOpen}
                expanded={session.transcriptOpen}
                onClick={() => toggleOkiTranscript()}
              >
                <MessageCircle className="size-[18px]" aria-hidden="true" />
              </RoundBtn>
              <HangupWithTip label={t.hangup} onClick={requestHangup} />
            </div>
          </div>
          {session.transcriptOpen && !leaving && (
            <TranscriptList turns={session.turns} recordingLabel={t.recording} />
          )}
        </div>
      </div>
    </>
  );
}

/** Красная «положить трубку» с подсказкой «Завершить разговор».
 * Подсказка рисуется порталом в body под кнопкой: раньше она была над кнопкой и обрезалась
 * верхним краем окна и overflow-hidden панели. */
function HangupWithTip({ label, onClick }: { label: string; onClick: () => void }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean } | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const el = anchorRef.current;
    if (!el) return;
    const place = () => {
      const r = el.getBoundingClientRect();
      const tipH = 34;
      const below = r.bottom + 8;
      const above = below + tipH > window.innerHeight - 4;
      const top = above ? Math.max(4, r.top - 8 - tipH) : below;
      const left = Math.min(Math.max(r.left + r.width / 2, 80), window.innerWidth - 80);
      setPos({ top, left, above });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  return (
    <div
      ref={anchorRef}
      className="relative shrink-0"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <RoundBtn testId="oki-voice-hangup" label={label} danger onClick={onClick}>
        <Phone className="size-[18px] rotate-[135deg]" aria-hidden="true" />
      </RoundBtn>
      {typeof document !== "undefined" &&
        createPortal(
          <span
            data-testid="oki-voice-hangup-tip"
            aria-hidden="true"
            className={cn(
              "pointer-events-none fixed z-[120] -translate-x-1/2 transition-opacity duration-100",
              open && pos ? "opacity-100" : "opacity-0",
            )}
            style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
          >
            <span
              className={cn(
                "absolute left-1/2 size-2 -translate-x-1/2 rotate-45 bg-black",
                pos?.above ? "-bottom-1" : "-top-1",
              )}
              aria-hidden="true"
            />
            <span className="relative block whitespace-nowrap rounded-lg bg-black px-2.5 py-1 text-[12px] leading-tight text-white shadow-lg">
              {label}
            </span>
          </span>,
          document.body,
        )}
    </div>
  );
}

let barMounts = 0;

/** Один портал на кабинет, даже если панель встроена в несколько экранов. */
export function OkiVoiceBar() {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [docked, setDocked] = useState(false);
  const [active, setActive] = useState(false);
  useEffect(() => {
    barMounts += 1;
    const isPrimary = barMounts === 1;
    setActive(isPrimary);
    const slot = document.getElementById("oki-voice-bar-slot");
    setDocked(Boolean(slot));
    setTarget(slot ?? document.body);
    return () => {
      barMounts -= 1;
    };
  }, []);
  // ?okiPanelPreview=1 - только для скриншотов трёх состояний панели без микрофона и сервера голоса.
  useEffect(() => {
    if (!active) return;
    const q = new URLSearchParams(window.location.search).get("okiPanelPreview");
    if (!q) return;
    applyOkiVoicePreview({
      open: true,
      state: "listening",
      level: 0.5,
      transcriptOpen: q === "chat",
      settingsOpen: q === "gear",
      turns: [
        { id: "p1", role: "user", text: "Здорово, чел" },
        { id: "p2", role: "oki", text: "Привет! Какой рилс сделаем сегодня?" },
        { id: "p3", role: "user", text: "", recording: true },
      ],
    });
  }, [active]);
  if (!active || !target) return null;
  return createPortal(<CallBarInner docked={docked} />, target);
}
