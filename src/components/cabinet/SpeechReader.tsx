import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  FlipHorizontal,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLockDocumentScroll } from "@/hooks/use-lock-document-scroll";
import { DEFAULT_YAPPING_ASPECT, type YappingAspectRatio } from "@/lib/yapping-recording";
import {
  DEFAULT_READING_SPEED,
  activeCueIndex,
  advanceSpeechProgress,
  buildSpeechCues,
  computeCreditsOffset,
  cueMillis,
} from "@/lib/teleprompter";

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
    cameraPreview: "Предпросмотр с фронтальной камеры",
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
    cameraPreview: "Front camera preview",
    mirror: "Mirror",
  },
} as const;

export default function SpeechReader({
  script,
  lang,
  aspect = DEFAULT_YAPPING_ASPECT,
  recording,
  beforeSettings,
}: {
  script: string;
  lang: "ru" | "en";
  aspect?: YappingAspectRatio;
  cameraEnabled?: boolean;
  recording?: { stream: MediaStream | null; active: boolean; controls: ReactNode };
  /** Блок под кнопками записи, над ползунками (например, выбор первой фразы). Текст суфлёра всегда сверху, у камеры. */
  beforeSettings?: ReactNode;
}) {
  const t = copy[lang];
  const cues = useMemo(() => buildSpeechCues(script), [script]);
  const length = cues.length;
  const [mirrored, setMirrored] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [wpm, setWpm] = useState(DEFAULT_READING_SPEED);
  const [size, setSize] = useState(28);

  const videoRef = useRef<HTMLVideoElement>(null);
  const current = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const cueRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const metricsRef = useRef<{ offsets: number[]; heights: number[] }>({ offsets: [], heights: [] });

  const progressRef = useRef(0);
  const indexRef = useRef(0);
  const wpmRef = useRef(wpm);
  const sizeRef = useRef(size);
  const lastFrameRef = useRef<number | null>(null);
  const dragRef = useRef<{ pointerId: number; lastY: number; wasPlaying: boolean } | null>(null);

  wpmRef.current = wpm;
  sizeRef.current = size;

  const isRecording = recording?.active;
  const recordingStream = recording?.stream ?? null;
  const cameraVisible = Boolean(recordingStream);

  const measureCues = useCallback(() => {
    const offsets: number[] = [];
    const heights: number[] = [];
    for (let i = 0; i < length; i++) {
      const el = cueRefs.current[i];
      offsets.push(el ? el.offsetTop : 0);
      heights.push(el ? el.offsetHeight : 0);
    }
    metricsRef.current = { offsets, heights };
  }, [length]);

  const applyVisualPosition = useCallback(
    (progress: number) => {
      const fallbackStep = Math.round(sizeRef.current * 1.45 + 20);
      const offsetPx = computeCreditsOffset(
        progress,
        metricsRef.current.offsets,
        metricsRef.current.heights,
        fallbackStep,
      );
      if (trackRef.current) {
        trackRef.current.style.transform = `translate3d(0, ${-offsetPx.toFixed(2)}px, 0)`;
      }
      if (progressBarRef.current) {
        const pct = length > 0 ? Math.min(100, Math.max(0, (progress / length) * 100)) : 0;
        progressBarRef.current.style.width = `${pct.toFixed(2)}%`;
      }
    },
    [length],
  );

  const setProgressImmediate = useCallback(
    (nextProgress: number) => {
      const clamped = Math.min(length, Math.max(0, nextProgress));
      progressRef.current = clamped;
      applyVisualPosition(clamped);
      const nextIndex = activeCueIndex(clamped, length);
      if (nextIndex !== indexRef.current) {
        indexRef.current = nextIndex;
        setIndex(nextIndex);
      }
    },
    [applyVisualPosition, length],
  );

  const flushProgress = useCallback(
    (now = performance.now()) => {
      if (lastFrameRef.current === null) return;
      const dt = Math.min(250, Math.max(0, now - lastFrameRef.current));
      lastFrameRef.current = now;
      if (dt <= 0) return;
      const next = advanceSpeechProgress(progressRef.current, dt, cues, wpmRef.current);
      setProgressImmediate(next);
      if (next >= length) {
        lastFrameRef.current = null;
        setPlaying(false);
      }
    },
    [cues, length, setProgressImmediate],
  );

  // Reset position when script changes
  useEffect(() => {
    lastFrameRef.current = null;
    progressRef.current = 0;
    indexRef.current = 0;
    setIndex(0);
    setPlaying(false);
    measureCues();
    applyVisualPosition(0);
  }, [script, measureCues, applyVisualPosition]);

  // Re-measure cue heights whenever text size, script, or container width changes
  useLayoutEffect(() => {
    measureCues();
    applyVisualPosition(progressRef.current);
  }, [size, script, measureCues, applyVisualPosition]);

  useEffect(() => {
    const stage = current.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      measureCues();
      applyVisualPosition(progressRef.current);
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [measureCues, applyVisualPosition]);

  useEffect(() => {
    if (isRecording === undefined) return;
    if (isRecording) {
      lastFrameRef.current = null;
      setProgressImmediate(0);
    }
    setPlaying(isRecording);
  }, [isRecording, setProgressImmediate]);

  useEffect(() => {
    current.current?.focus();
  }, []);

  // Continuous 60fps upward credits scroll while playing
  useEffect(() => {
    if (!playing || length === 0) {
      lastFrameRef.current = null;
      return;
    }
    if (progressRef.current >= length) {
      setProgressImmediate(0);
    }
    measureCues();
    applyVisualPosition(progressRef.current);
    lastFrameRef.current = performance.now();
    let rafId = 0;
    let boundaryTimer: number | null = null;

    const scheduleBoundary = () => {
      if (boundaryTimer !== null) window.clearTimeout(boundaryTimer);
      if (lastFrameRef.current === null || progressRef.current >= length) return;
      const idx = Math.min(length - 1, Math.floor(progressRef.current));
      const fracLeft = Math.floor(progressRef.current) + 1 - progressRef.current;
      const waitMs = Math.max(1, Math.ceil(fracLeft * cueMillis(cues[idx]!, wpmRef.current)));
      boundaryTimer = window.setTimeout(() => {
        boundaryTimer = null;
        flushProgress(performance.now());
        scheduleBoundary();
      }, waitMs);
    };

    const step = () => {
      flushProgress(performance.now());
      if (lastFrameRef.current !== null) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    scheduleBoundary();
    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (boundaryTimer !== null) window.clearTimeout(boundaryTimer);
      lastFrameRef.current = null;
    };
  }, [playing, wpm, cues, length, measureCues, applyVisualPosition, flushProgress, setProgressImmediate]);

  useEffect(() => {
    function hide() {
      flushProgress();
      setPlaying(false);
    }
    function onVisibilityChange() {
      if (document.hidden) hide();
    }
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [flushProgress]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = recordingStream;
    if (recordingStream) {
      void el.play?.()?.catch?.(() => {});
    }
  }, [recordingStream]);

  const jump = (to: number) => {
    lastFrameRef.current = null;
    setPlaying(false);
    setProgressImmediate(Math.min(Math.max(0, length - 1), Math.max(0, to)));
  };

  const nudgeByPixels = (deltaPx: number) => {
    if (length === 0) return;
    const idx = activeCueIndex(progressRef.current, length);
    const measuredHeight = metricsRef.current.heights[idx] ?? 0;
    const stepPx = measuredHeight > 0 ? measuredHeight + 20 : Math.round(sizeRef.current * 1.45 + 20);
    setProgressImmediate(progressRef.current + deltaPx / Math.max(24, stepPx));
  };

  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  wheelRef.current = (e: WheelEvent) => {
    if (length === 0 || Math.abs(e.deltaY) < 0.5) return;
    if (playing) flushProgress();
    nudgeByPixels(e.deltaY);
  };

  // Native non-passive listeners: swipes/wheel on the prompter never scroll the page (iOS Safari, Android Chrome)
  useEffect(() => {
    const stage = current.current;
    if (!stage) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      wheelRef.current(e);
    };
    const onTouch = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("touchmove", onTouch, { passive: false });
    return () => {
      stage.removeEventListener("wheel", onWheel);
      stage.removeEventListener("touchmove", onTouch);
    };
  }, []);

  // While the prompter is scrolling (or dragged / recording) the page itself stays still
  useLockDocumentScroll(playing || Boolean(isRecording));

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (length === 0 || e.button !== 0) return;
    if (playing) flushProgress();
    dragRef.current = { pointerId: e.pointerId, lastY: e.clientY, wasPlaying: playing };
    if (playing) setPlaying(false);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dy = drag.lastY - e.clientY;
    drag.lastY = e.clientY;
    nudgeByPixels(dy);
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (drag.wasPlaying && progressRef.current < length) {
      setPlaying(true);
    }
  };

  return (
    <section className="min-w-0 space-y-4" data-testid="speech-reader" data-aspect-ratio={aspect}>
      <div
        data-testid="speech-viewport"
        data-aspect={aspect}
        className={
          aspect === "16:9"
            ? "relative isolate aspect-video w-full min-h-[210px] max-h-[420px] touch-none overscroll-none [overscroll-behavior:none] select-none overflow-hidden rounded-2xl [-webkit-text-size-adjust:100%] [text-size-adjust:100%] border border-white/15 bg-[#151515] text-white sm:max-h-[460px]"
            : "relative isolate h-[38svh] min-h-[260px] max-h-[420px] touch-none overscroll-none [overscroll-behavior:none] select-none overflow-hidden rounded-2xl [-webkit-text-size-adjust:100%] [text-size-adjust:100%] border border-white/15 bg-[#151515] text-white sm:h-[44svh] sm:max-h-[460px]"
        }
        ref={current}
        tabIndex={-1}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        {cameraVisible && (
          <>
            <video
              ref={videoRef}
              aria-label={t.cameraPreview}
              autoPlay
              muted
              playsInline
              className="absolute inset-0 -z-20 size-full -scale-x-100 object-cover opacity-55"
            />
            <div className="pointer-events-none absolute inset-0 -z-10 bg-black/45" aria-hidden="true" />
          </>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-2.5 z-20 flex justify-center px-3">
          <p className="rounded-full bg-black/55 px-3 py-0.5 text-[11px] font-medium text-white/80 backdrop-blur-sm tabular-nums">
            {t.step} {Math.min(length, index + 1)} / {length}
          </p>
        </div>

        {/* Eye-line guide near camera */}
        <div
          className={
            aspect === "16:9"
              ? "pointer-events-none absolute inset-x-2.5 top-[68px] z-10 flex items-center justify-between sm:inset-x-4 sm:top-[88px]"
              : "pointer-events-none absolute inset-x-2.5 top-[88px] z-10 flex items-center justify-between sm:inset-x-4 sm:top-[108px]"
          }
          aria-hidden="true"
        >
          <span className="h-5 w-1 rounded-full bg-peach/90" />
          <span className="mx-2 h-px flex-1 bg-white/[0.07]" />
          <span className="h-5 w-1 rounded-full bg-peach/90" />
        </div>

        {/* Top & bottom movie-credits fade masks */}
        <div
          className={
            cameraVisible
              ? "pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-black/85 via-black/45 to-transparent"
              : "pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-[#151515] via-[#151515]/80 to-transparent"
          }
          aria-hidden="true"
        />
        <div
          className={
            cameraVisible
              ? "pointer-events-none absolute inset-x-0 bottom-0 z-10 h-20 bg-gradient-to-t from-black/85 via-black/50 to-transparent"
              : "pointer-events-none absolute inset-x-0 bottom-0 z-10 h-20 bg-gradient-to-t from-[#151515] via-[#151515]/85 to-transparent"
          }
          aria-hidden="true"
        />

        <div className={mirrored ? "h-full w-full -scale-x-100" : "h-full w-full"} data-testid="speech-text">
          <div
            ref={trackRef}
            data-testid="speech-track"
            className="mx-auto flex w-full max-w-[52ch] flex-col gap-5 px-6 pt-[76px] pb-[260px] text-center will-change-transform [-webkit-text-size-adjust:100%] [text-size-adjust:100%] sm:px-8 sm:pt-[96px] sm:pb-[320px]"
          >
            {cues.map((item, i) => (
              <p
                key={i}
                ref={(el) => {
                  cueRefs.current[i] = el;
                }}
                data-testid={i === index ? "speech-current" : undefined}
                data-cue-index={i}
                className={
                  i === index
                    ? "font-semibold leading-snug text-white transition-colors duration-200 whitespace-normal break-words [hyphens:none] [text-wrap:pretty]"
                    : i < index
                      ? "font-semibold leading-snug text-white/35 transition-colors duration-200 whitespace-normal break-words [hyphens:none] [text-wrap:pretty]"
                      : "font-semibold leading-snug text-white/75 transition-colors duration-200 whitespace-normal break-words [hyphens:none] [text-wrap:pretty]"
                }
                style={{ fontSize: size, lineHeight: 1.375, WebkitTextSizeAdjust: "100%", textSizeAdjust: "100%" }}
              >
                {item.text}
              </p>
            ))}
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 z-20 h-1 bg-white/10">
          <div ref={progressBarRef} className="h-full bg-peach" />
        </div>
      </div>

      {aspect === "16:9" && (
        <p className="text-center text-xs text-muted-foreground" data-testid="teleprompter-frame-hint">
          {lang === "en" ? "Frame 16:9" : "Кадр 16:9"}
        </p>
      )}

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
          className={
            recording
              ? "h-11 max-w-60 flex-1 rounded-full border border-border bg-card px-2 text-foreground hover:bg-muted"
              : "h-11 max-w-60 flex-1 rounded-full bg-peach px-2 font-semibold text-peach-foreground hover:bg-peach hover:brightness-105"
          }
          onClick={() => {
            if (playing) {
              flushProgress();
              setPlaying(false);
            } else {
              if (progressRef.current >= length) setProgressImmediate(0);
              setPlaying(true);
            }
          }}
        >
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          {recording?.active ? (playing ? t.pauseText : t.resumeText) : playing ? t.pause : t.play}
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

      {beforeSettings}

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
              const nextWpm = Number(e.target.value);
              if (nextWpm !== wpm && playing) flushProgress();
              wpmRef.current = nextWpm;
              setWpm(nextWpm);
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

      <div className="flex justify-center">
        <Button
          type="button"
          variant={mirrored ? "secondary" : "outline"}
          className="h-11 rounded-full px-5"
          aria-pressed={mirrored}
          onClick={() => setMirrored(!mirrored)}
        >
          <FlipHorizontal aria-hidden /> {t.mirror}
        </Button>
      </div>
    </section>
  );
}
