import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FlipHorizontal,
  Pause,
  Play,
  RotateCcw,
  Video,
  VideoOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DEFAULT_READING_SPEED, buildSpeechCues, cueMillis } from "@/lib/teleprompter";

const copy = {
  ru: {
    step: "Фраза",
    play: "Начать чтение",
    pause: "Пауза",
    pauseText: "Пауза текста",
    resumeText: "Продолжить текст",
    prev: "Назад",
    next: "Дальше",
    reset: "С начала",
    speed: "Темп, слов в минуту",
    size: "Размер текста",
    cameraOn: "Показать себя",
    cameraOff: "Выключить камеру",
    cameraPending: "Жду разрешения камеры…",
    cameraNotAvailable: "Камера недоступна. Продолжай читать без неё.",
    cameraPreview: "Предпросмотр с фронтальной камеры",
    privacy: "Камера только для предпросмотра. Видео и звук не записываются и не отправляются.",
    mirror: "Зеркало",
  },
  en: {
    step: "Cue",
    play: "Start reading",
    pause: "Pause",
    pauseText: "Pause text",
    resumeText: "Resume text",
    prev: "Previous",
    next: "Next",
    reset: "Restart",
    speed: "Speed, words per minute",
    size: "Text size",
    cameraOn: "Show camera preview",
    cameraOff: "Turn off camera",
    cameraPending: "Waiting for camera permission…",
    cameraNotAvailable: "Camera unavailable. You can still read the script.",
    cameraPreview: "Front camera preview",
    privacy: "Preview only. Video and audio are not recorded or sent anywhere.",
    mirror: "Mirror",
  },
} as const;

export default function SpeechReader({
  script,
  lang,
  cameraEnabled = true,
  recording,
}: {
  script: string;
  lang: "ru" | "en";
  cameraEnabled?: boolean;
  recording?: { stream: MediaStream | null; active: boolean; controls: ReactNode };
}) {
  const t = copy[lang];
  const cues = useMemo(() => buildSpeechCues(script), [script]);
  const [mirrored, setMirrored] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [wpm, setWpm] = useState(DEFAULT_READING_SPEED);
  const [size, setSize] = useState(28);
  const [camera, setCamera] = useState<"off" | "waiting" | "on" | "error">("off");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestRef = useRef(0);
  const cue = cues[index];
  const cueTime = cue ? cueMillis(cue, wpm) : 0;
  const length = cues.length;
  const elapsed = useRef(0);
  const started = useRef<number | null>(null);
  const isRecording = recording?.active;
  const recordingStream = recording?.stream;
  const cameraVisible = camera === "on" || Boolean(recordingStream);
  useEffect(() => {
    if (isRecording === undefined) return;
    if (isRecording) {
      elapsed.current = 0;
      started.current = null;
      setIndex(0);
    }
    setPlaying(isRecording);
  }, [isRecording]);
  function rememberPosition() {
    if (started.current !== null && cueTime) {
      elapsed.current = Math.min(
        1,
        elapsed.current + (performance.now() - started.current) / cueTime,
      );
      started.current = null;
    }
  }
  const current = useRef<HTMLDivElement>(null);

  useEffect(() => {
    current.current?.focus();
  }, []);
  useEffect(() => {
    if (!playing || !cueTime) return;
    started.current = performance.now();
    const timer = window.setTimeout(
      () => {
        elapsed.current = 0;
        started.current = null;
        if (index >= length - 1) setPlaying(false);
        else setIndex(index + 1);
      },
      cueTime * (1 - elapsed.current),
    );
    return () => window.clearTimeout(timer);
  }, [playing, cueTime, index, length]);

  const stopCamera = useCallback(() => {
    requestRef.current += 1;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    function hide() {
      setPlaying(false);
      stopCamera();
      setCamera("off");
    }
    function onVisibilityChange() {
      if (document.hidden) hide();
    }
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stopCamera();
    };
  }, [stopCamera]);
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = recordingStream ?? streamRef.current;
  }, [camera, recordingStream]);

  async function startCamera() {
    const request = ++requestRef.current;
    setCamera("waiting");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("camera unavailable");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      if (request !== requestRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCamera("on");
    } catch {
      if (request === requestRef.current) setCamera("error");
    }
  }

  const jump = (to: number) => {
    elapsed.current = 0;
    started.current = null;
    setPlaying(false);
    setIndex(Math.min(length - 1, Math.max(0, to)));
  };
  return (
    <section className="min-w-0 space-y-4" data-testid="speech-reader">
      <div
        className="relative isolate min-h-[35svh] overflow-hidden rounded-2xl border border-white/15 bg-[#151515] text-white sm:min-h-[42svh]"
        ref={current}
        tabIndex={-1}
      >
        {cameraVisible && (
          <video
            ref={videoRef}
            aria-label={t.cameraPreview}
            autoPlay
            muted
            playsInline
            className="absolute inset-0 -z-10 size-full -scale-x-100 object-cover opacity-60"
          />
        )}
        <div
          className="mx-auto my-2 max-w-[52ch] rounded-xl px-4 py-3 text-center"
          style={{ backgroundColor: cameraVisible ? "#000c" : undefined }}
        >
          <p className="mb-3 text-xs font-medium text-white/75 tabular-nums">
            {t.step} {index + 1} / {length}
          </p>
          <div className={mirrored ? "-scale-x-100" : undefined} data-testid="speech-text">
            <p
              className="font-semibold leading-tight [overflow-wrap:anywhere]"
              style={{ fontSize: size }}
              data-testid="speech-current"
            >
              {cue?.text}
            </p>
            {cues[index + 1] && (
              <p
                className="mt-4 leading-snug text-white/60 [overflow-wrap:anywhere]"
                style={{ fontSize: Math.max(16, size * 0.7) }}
              >
                {cues[index + 1]?.text}
              </p>
            )}
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-1 bg-white/10">
          <div className="h-full bg-peach" style={{ width: ((index + 1) / length) * 100 + "%" }} />
        </div>
      </div>
      {recording?.controls}
      <div className="flex items-center justify-center gap-2">
        <Button
          type="button"
          className="size-11 rounded-full"
          variant="outline"
          aria-label={t.prev}
          disabled={index <= 0}
          onClick={() => jump(index - 1)}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          type="button"
          className={recording ? "h-11 max-w-60 flex-1 rounded-full border border-border bg-card px-2 text-foreground hover:bg-muted" : "h-11 max-w-60 flex-1 rounded-full bg-peach px-2 font-semibold text-peach-foreground hover:bg-peach hover:brightness-105"}
          onClick={() => {
            if (playing) rememberPosition();
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {recording?.active ? (playing ? t.pauseText : t.resumeText) : (playing ? t.pause : t.play)}
        </Button>
        <Button
          type="button"
          className="size-11 rounded-full"
          variant="outline"
          aria-label={t.next}
          disabled={index >= length - 1}
          onClick={() => jump(index + 1)}
        >
          <ChevronRight aria-hidden />
        </Button>
        <Button
          type="button"
          className="size-11 rounded-full"
          variant="outline"
          aria-label={t.reset}
          title={t.reset}
          onClick={() => jump(0)}
        >
          <RotateCcw aria-hidden />
        </Button>
      </div>
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 sm:gap-6">
        <label className="grid gap-1 text-sm font-medium">
          <span className="flex justify-between gap-2">
            {t.speed} <span className="tabular-nums">{wpm}</span>
          </span>
          <input
            className="h-6 w-full min-w-0 cursor-pointer accent-brand"
            type="range"
            min={60}
            max={210}
            step={5}
            value={wpm}
            onChange={(e) => {
              if (Number(e.target.value) !== wpm && playing) rememberPosition();
              setWpm(Number(e.target.value));
            }}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          <span className="flex justify-between gap-2">
            {t.size} <span className="tabular-nums">{size}</span>
          </span>
          <input
            className="h-6 w-full min-w-0 cursor-pointer accent-brand"
            type="range"
            min={18}
            max={44}
            step={2}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
          />
        </label>
      </div>
      {cameraEnabled && (
        <>
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              type="button"
              variant={mirrored ? "secondary" : "outline"}
              className="h-11 flex-1 rounded-full px-3"
              aria-pressed={mirrored}
              onClick={() => setMirrored(!mirrored)}
            >
              <FlipHorizontal aria-hidden /> {t.mirror}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1 rounded-full px-3"
              disabled={camera === "waiting"}
              onClick={() => {
                if (camera === "on") {
                  stopCamera();
                  setCamera("off");
                } else void startCamera();
              }}
            >
              {camera === "on" ? <VideoOff aria-hidden /> : <Video aria-hidden />}
              {camera === "on" ? t.cameraOff : camera === "waiting" ? t.cameraPending : t.cameraOn}
            </Button>
          </div>
          {camera === "error" && (
            <p role="status" className="text-sm">
              {t.cameraNotAvailable}
            </p>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground">{t.privacy}</p>
        </>
      )}
    </section>
  );
}
