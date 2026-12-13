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
  Play,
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
  getOkiPlayPending,
  getOkiVoiceEpoch,
  playPendingOkiSpeech,
  subscribeOkiPlayPending,
  readAutoplay,
  readVoiceAutoplay,
  stopOkiSpeech,
  subscribeAutoplay,
  subscribeOkiSpeech,
  getOkiVoiceNotice,
  setOkiVoiceNotice,
  subscribeOkiVoiceNotice,
  type OkiVoiceNotice,
  unlockOkiAudio,
  writeAutoplay,
} from "@/lib/oki-voice-client";
import { reportOkiVoiceIssue } from "@/lib/oki-voice.functions";
import { newSttRequestId, transcribeOkiAudio } from "@/lib/oki-stt-client";
import { installOkiLatencyReporter } from "@/lib/oki-latency-report";
import { createVadCalibration, vadSample, vadThreshold, type VadCalibration } from "@/lib/oki-voice-vad";
import { transcribeWithRetry } from "@/lib/oki-stt-retry";
import {
  appendOkiTurn,
  clearRecordingTurn,
  deliverOkiTranscript,
  acquireOkiVoiceMic,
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
import { OkiFace } from "./OkiFace";
import { OKI_LIVE_OPEN_EVENT, OkiLiveTalk } from "./OkiLiveTalk";
import { getOkiLiveAccess } from "@/lib/oki-live.functions";
import { cn } from "@/lib/utils";
import { okiLatencyExtra, okiLatencyMark, okiLatencyServer, okiLatencyStartTurn } from "@/lib/oki-latency";

const WAVE_BARS = 22;
/** Пауза после речи, по которой считаем, что человек договорил (дольше, чтобы не рубить фразу на вдохе). */
/** Сколько ждём начала речи, прежде чем подсказать про микрофон. */
const NO_SPEECH_HINT_MS = 5000;
const SILENCE_MS = 1100;
/** Меньше такого звучания (сумма кадров громче порога) - это щелчок или вдох, а не фраза: не отправляем. */
const MIN_VOICED_MS = 400;
/** 1.422: если речь была, запись не тянется дольше ~12 с после её начала - даже если тишину не удалось определить. */
const MAX_AFTER_SPEECH_MS = 12000;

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

function OkiCallAvatar({
  state,
  level,
  label,
}: {
  state: OkiCallState;
  level: number;
  reduce: boolean;
  label: string;
}) {
  // Лицо OKI по референсу: покой и речь - глаза, слушает и думает - три точки с волной.
  return (
    <OkiFace
      state={state}
      size={44}
      testId="oki-voice-avatar"
      svgTestId="oki-voice-blob"
      label={label}
      fill="#ffffff"
      cut="#1c1c1e"
      className="size-11"
      pulse="live"
      level={level}
    />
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

function useVoiceCallEngine() {
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const micAnalyserRef = useRef<ReturnType<typeof createMicAnalyser>>(null);
  /** Когда началось прослушивание, и самый громкий уровень с тех пор: для подсказки «Не слышу тебя». */
  const listenSinceRef = useRef(0);
  const maxLevelRef = useRef(0);
  const noSpeechShownRef = useRef(false);
  const reportedRef = useRef(new Set<string>());
  /** 1.422: калибровка шумового фона и адаптивный порог речи для текущей записи. */
  const vadRef = useRef<VadCalibration>(createVadCalibration());
  const endReasonRef = useRef<"silence" | "cap" | "limit">("limit");

  /** Клиентская отметка в журнал сервера: причина и числа, без текста речи. Одна на причину за сессию. */
  const reportVoiceIssue = (
    reason: "no_speech" | "empty_record" | "stt_retry" | "stt_failed" | "turn",
    extra: { bytes?: number; mime?: string; detail?: string } = {},
  ) => {
    // 1.422: отметка «turn» пишется на каждой реплике, остальные - одна на причину за сессию.
    if (reason !== "turn") {
      if (reportedRef.current.has(reason)) return;
      reportedRef.current.add(reason);
    }
    const track = streamRef.current?.getAudioTracks()[0];
    const payload = {
      reason,
      ctx: (typeof micAnalyserRef.current?.ctxState === "function" ? micAnalyserRef.current.ctxState() : "none"),
      track: track ? (track.readyState + (track.enabled ? "" : "-off")).slice(0, 20) : "none",
      maxLevel: Math.min(1, Math.max(0, Math.round(maxLevelRef.current * 100) / 100)),
      threshold: Math.round(vadThreshold(vadRef.current) * 1000) / 1000,
      sec: listenSinceRef.current ? Math.round((performance.now() - listenSinceRef.current) / 100) / 10 : 0,
      ...(extra.bytes !== undefined ? { bytes: Math.max(0, Math.round(extra.bytes)) } : {}),
      ...(extra.mime ? { mime: extra.mime.slice(0, 40) } : {}),
      ...(extra.detail ? { detail: extra.detail.slice(0, 20) } : {}),
    };
    try {
      void reportOkiVoiceIssue({ data: payload }).catch(() => undefined);
    } catch {
      /* optional */
    }
  };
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
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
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
    // 1.422: на каждой отправленной реплике - длительность записи, громкость, порог и формат. Без текста речи и секретов.
    reportVoiceIssue("turn", { bytes: blob.size, mime: blob.type, detail: endReasonRef.current });
    if (blob.size < 200) {
      reportVoiceIssue("empty_record", { bytes: blob.size, mime: blob.type });
      setOkiVoiceNotice("noSpeech");
      finishingRef.current = false;
      if (getOkiVoiceSession().open && !getOkiVoiceSession().muted) setOkiCallState("idle");
      else setOkiCallState("idle");
      return;
    }
    try {
      // 1.423: запись уходит бинарным телом (без base64); один номер запроса на реплику, повтор после обрыва не дублирует работу.
      okiLatencyMark("audio_encoded");
      const reqId = newSttRequestId();
      let sttAttempts = 0;
      const res = await transcribeWithRetry(
        (signal, attempt) => {
          sttAttempts = attempt;
          okiLatencyMark("stt_sent");
          return transcribeOkiAudio(blob, reqId, signal);
        },
        {
          isCancelled: hungUp,
          onRetry: (r) => reportVoiceIssue("stt_retry", { detail: r.reason, bytes: blob.size, mime: blob.type }),
        },
      );
      okiLatencyExtra("stt_attempts", sttAttempts);
      okiLatencyExtra("audio_kb", blob.size / 1024);
      if (!res.ok) reportVoiceIssue("stt_failed", { detail: res.error.slice(0, 20), bytes: blob.size, mime: blob.type });
      if (hungUp()) {
        clearRecordingTurn();
        finishingRef.current = false;
        return;
      }
      okiLatencyMark("stt_done");
      if (res.ok) okiLatencyServer(res.timing);
      // 1.420: сбой распознавания больше не молчит - панель пишет «Голос временно недоступен».
      if (res.ok) setOkiVoiceNotice(null);
      else if (res.error === "unavailable") setOkiVoiceNotice("unavailable");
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
      /* ответ не получился - остаёмся в разговоре, но честно пишем про сбой */
      setOkiVoiceNotice("unavailable");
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
        if (stream !== streamRef.current) stream.getTracks().forEach((tr) => tr.stop());
        if (gen === startGenRef.current) startingRef.current = false;
        return;
      }
      if (stream !== streamRef.current) {
        streamRef.current?.getTracks().forEach((tr) => tr.stop());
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
      listenSinceRef.current = performance.now();
      maxLevelRef.current = 0;
      vadRef.current = createVadCalibration();
      endReasonRef.current = "limit";
      noSpeechShownRef.current = false;
      if (getOkiVoiceNotice() === "noSpeech") setOkiVoiceNotice(null);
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
        maxLevelRef.current = Math.max(maxLevelRef.current, level);
        // 1.422: первые ~400 мс - калибровка фона; пока звучит стартовый сигнал, микрофон приглушён и замеры не считаем.
        vadSample(vadRef.current, level, listenSinceRef.current ? now - listenSinceRef.current : 0, okiStartSfxRemainingMs() > 0);
        const threshold = vadThreshold(vadRef.current);
        if (speechAtRef.current && now - speechAtRef.current > MAX_AFTER_SPEECH_MS) {
          // 1.422: потолок ~12 с после начала речи - запись уходит, даже если тишина так и не определилась.
          endReasonRef.current = "cap";
          okiLatencyStartTurn(now);
          okiLatencyMark("silence_detected");
          void finish(true);
          return;
        }
        if (level > threshold) {
          if (noSpeechShownRef.current) {
            noSpeechShownRef.current = false;
            if (getOkiVoiceNotice() === "noSpeech") setOkiVoiceNotice(null);
          }
          if (!speechAtRef.current) speechAtRef.current = now;
          silentAtRef.current = 0;
          voicedMsRef.current += dt;
        } else if (
          !speechAtRef.current &&
          !noSpeechShownRef.current &&
          listenSinceRef.current &&
          now - listenSinceRef.current > NO_SPEECH_HINT_MS
        ) {
          // 1.421: за 5 с речи не слышно - подсказка вместо тишины и отметка в журнал сервера.
          noSpeechShownRef.current = true;
          setOkiVoiceNotice("noSpeech");
          reportVoiceIssue("no_speech");
        } else if (speechAtRef.current && now - speechAtRef.current > MIN_SPEECH_MS) {
          if (!silentAtRef.current) silentAtRef.current = now;
          if (now - silentAtRef.current > SILENCE_MS) {
            // Слишком коротко для фразы: выбрасываем запись и слушаем дальше, на распознавание ничего не уходит.
            if (voicedMsRef.current < MIN_VOICED_MS) {
              void finish(false);
              return;
            }
            endReasonRef.current = "silence";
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
let liveAccessCache: { at: number; available: boolean } | null = null;

/** «Живой разговор» в меню - только если сервер подтвердил подписку (ИИ при этом не вызывается). */
function useOkiLiveAvailable(menuOpen: boolean): boolean {
  const [available, setAvailable] = useState(liveAccessCache?.available ?? false);
  useEffect(() => {
    if (!menuOpen) return;
    if (liveAccessCache && Date.now() - liveAccessCache.at < 60_000) {
      setAvailable(liveAccessCache.available);
      return;
    }
    let alive = true;
    getOkiLiveAccess()
      .then((r) => {
        liveAccessCache = { at: Date.now(), available: r.available };
        if (alive) setAvailable(r.available);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [menuOpen]);
  return available;
}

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
  const liveAvailable = useOkiLiveAvailable(open);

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
          {liveAvailable && (
            <button
              type="button"
              role="menuitem"
              data-testid="oki-voice-menu-live"
              onClick={() => {
                setOkiVoiceSettingsOpen(false);
                endOkiVoiceSession();
                window.dispatchEvent(new CustomEvent(OKI_LIVE_OPEN_EVENT));
              }}
              className={row}
            >
              <Mic className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{lang === "en" ? "Live talk" : "Живой разговор"}</span>
            </button>
          )}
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
  const [voiceNotice, setVoiceNotice] = useState<OkiVoiceNotice>(getOkiVoiceNotice());
  useEffect(() => subscribeOkiVoiceNotice(setVoiceNotice), []);
  // 1.423: ответ готов, но звук не пошёл за ~4 с - показываем «Прослушать».
  const listenPending = useSyncExternalStore(
    subscribeOkiPlayPending,
    () => getOkiPlayPending() !== null,
    () => false,
  );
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
    voiceNotice && session.state !== "speaking" && session.state !== "thinking"
      ? voiceNotice === "subscription"
        ? t.subscription
        : voiceNotice === "noSpeech"
          ? t.noSpeech
          : t.unavailable
      : session.state === "listening"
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
          {listenPending && !leaving && (
            <div className="flex shrink-0 justify-center px-3 pb-3" data-testid="oki-voice-listen-row">
              <button
                type="button"
                data-testid="oki-voice-listen"
                onClick={() => void playPendingOkiSpeech()}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[14px] font-medium text-black outline-none transition-colors hover:bg-white/90 focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <Play className="size-4 fill-current" aria-hidden="true" />
                {t.listen}
              </button>
            </div>
          )}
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
  // 1.423: тайминги реплик уходят на сервер (только числа). Подключаем один раз.
  useEffect(() => {
    if (active) installOkiLatencyReporter();
  }, [active]);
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
  return (
    <>
      {createPortal(<CallBarInner docked={docked} />, target)}
      <OkiLiveTalk />
    </>
  );
}
