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
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLockDocumentScroll } from "@/hooks/use-lock-document-scroll";
import { DEFAULT_YAPPING_ASPECT, type YappingAspectRatio } from "@/lib/yapping-recording";
import {
  DEFAULT_READING_SPEED,
  buildSpeechCues,
  computeTotalTrackDistance,
  cueIndexForFraction,
  fractionForCueIndex,
  totalSpeechMillis,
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
    speedShort: "сл/мин",
    size: "Размер текста",
    cameraPreview: "Предпросмотр с фронтальной камеры",
    mirror: "Зеркало",
    fullscreen: "На весь экран",
    exitFullscreen: "Свернуть",
    smallerText: "Уменьшить текст",
    largerText: "Увеличить текст",
    slower: "Медленнее",
    faster: "Быстрее",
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
    speedShort: "wpm",
    size: "Text size",
    cameraPreview: "Front camera preview",
    mirror: "Mirror",
    fullscreen: "Full screen",
    exitFullscreen: "Exit full screen",
    smallerText: "Smaller text",
    largerText: "Larger text",
    slower: "Slower",
    faster: "Faster",
  },
} as const;

const FULLSCREEN_MIN_TEXT_SIZE = 44;
const MAX_TEXT_SIZE = 64;
const MIN_TEXT_SIZE = 18;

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
  const [fullscreen, setFullscreen] = useState(false);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [wpm, setWpm] = useState(DEFAULT_READING_SPEED);
  const [size, setSize] = useState(28);
  const [fullscreenSize, setFullscreenSize] = useState(48);

  const effectiveSize = fullscreen ? fullscreenSize : size;

  const videoRef = useRef<HTMLVideoElement>(null);
  const current = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const cueRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const metricsRef = useRef<{ offsets: number[]; heights: number[]; totalPx: number }>({
    offsets: [],
    heights: [],
    totalPx: 0,
  });

  /** Позиция прокрутки строго в долях [0..1] от полной длины дорожки - скорость px/с постоянна от начала до конца. */
  const fractionRef = useRef(0);
  const indexRef = useRef(0);
  const wpmRef = useRef(wpm);
  const sizeRef = useRef(effectiveSize);
  const lastFrameRef = useRef<number | null>(null);
  const dragRef = useRef<{ pointerId: number; lastY: number; wasPlaying: boolean } | null>(null);

  wpmRef.current = wpm;
  sizeRef.current = effectiveSize;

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
    const fallbackStep = Math.round(sizeRef.current * 1.45 + 20);
    const totalPx = computeTotalTrackDistance(offsets, heights, fallbackStep);
    metricsRef.current = { offsets, heights, totalPx };
  }, [length]);

  const applyVisualPosition = useCallback((fraction: number) => {
    const clamped = Math.min(1, Math.max(0, fraction));
    const offsetPx = clamped * metricsRef.current.totalPx;
    if (trackRef.current) {
      trackRef.current.style.transform = `translate3d(0, ${-offsetPx.toFixed(2)}px, 0)`;
    }
    if (progressBarRef.current) {
      progressBarRef.current.style.width = `${(clamped * 100).toFixed(2)}%`;
    }
  }, []);

  const setFractionImmediate = useCallback(
    (nextFraction: number) => {
      const clamped = Math.min(1, Math.max(0, nextFraction));
      fractionRef.current = clamped;
      applyVisualPosition(clamped);
      const nextIndex = cueIndexForFraction(
        clamped,
        cues,
        metricsRef.current.offsets,
        metricsRef.current.totalPx,
      );
      if (nextIndex !== indexRef.current) {
        indexRef.current = nextIndex;
        setIndex(nextIndex);
      }
    },
    [applyVisualPosition, cues],
  );

  const flushProgress = useCallback(
    (now = performance.now()) => {
      if (lastFrameRef.current === null) return;
      const dt = Math.min(250, Math.max(0, now - lastFrameRef.current));
      lastFrameRef.current = now;
      if (dt <= 0) return;
      const totalMs = totalSpeechMillis(cues, wpmRef.current);
      if (totalMs <= 0) {
        lastFrameRef.current = null;
        setPlaying(false);
        return;
      }
      const next = Math.min(1, fractionRef.current + dt / totalMs);
      setFractionImmediate(next);
      if (next >= 1) {
        lastFrameRef.current = null;
        setPlaying(false);
      }
    },
    [cues, setFractionImmediate],
  );

  // Reset position when script changes
  useEffect(() => {
    lastFrameRef.current = null;
    fractionRef.current = 0;
    indexRef.current = 0;
    setIndex(0);
    setPlaying(false);
    measureCues();
    applyVisualPosition(0);
  }, [script, measureCues, applyVisualPosition]);

  // Re-measure cue heights whenever text size, fullscreen, or script changes (keeping reading position)
  useLayoutEffect(() => {
    measureCues();
    applyVisualPosition(fractionRef.current);
  }, [effectiveSize, fullscreen, script, measureCues, applyVisualPosition]);

  useEffect(() => {
    const stage = current.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      measureCues();
      applyVisualPosition(fractionRef.current);
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [measureCues, applyVisualPosition, fullscreen]);

  useEffect(() => {
    if (isRecording === undefined) return;
    if (isRecording) {
      lastFrameRef.current = null;
      setFractionImmediate(0);
    }
    setPlaying(isRecording);
  }, [isRecording, setFractionImmediate]);

  useEffect(() => {
    current.current?.focus();
  }, []);

  // Выход из полноэкранного режима по Escape и синхронизация с нативным Fullscreen API
  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setFullscreen(false);
      }
    };
    const onFsChange = () => {
      if (typeof document !== "undefined" && !document.fullscreenElement) {
        /* Пользователь вышел из нативного fullscreen - закрываем оверлей тоже. */
        setFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [fullscreen]);

  const enterFullscreen = useCallback(() => {
    setFullscreenSize((prev) => Math.max(prev, size, FULLSCREEN_MIN_TEXT_SIZE));
    setFullscreen(true);
    try {
      const el = document.documentElement;
      if (el && typeof el.requestFullscreen === "function" && !document.fullscreenElement) {
        void el.requestFullscreen().catch(() => undefined);
      }
    } catch {
      /* На iOS Safari и при ограничениях браузера работает CSS-оверлей fixed inset-0. */
    }
  }, [size]);

  const exitFullscreen = useCallback(() => {
    setFullscreen(false);
    try {
      if (
        typeof document !== "undefined" &&
        document.fullscreenElement &&
        typeof document.exitFullscreen === "function"
      ) {
        void document.exitFullscreen().catch(() => undefined);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // Continuous 60fps upward credits scroll at strictly constant speed (px/s = totalPx / totalMs)
  useEffect(() => {
    if (!playing || length === 0) {
      lastFrameRef.current = null;
      return;
    }
    if (fractionRef.current >= 1) {
      setFractionImmediate(0);
    }
    measureCues();
    applyVisualPosition(fractionRef.current);
    lastFrameRef.current = performance.now();
    let rafId = 0;
    let boundaryTimer: number | null = null;

    const scheduleBoundary = () => {
      if (boundaryTimer !== null) window.clearTimeout(boundaryTimer);
      if (lastFrameRef.current === null || fractionRef.current >= 1) return;
      const totalMs = totalSpeechMillis(cues, wpmRef.current);
      if (totalMs <= 0) return;
      const curIdx = cueIndexForFraction(
        fractionRef.current,
        cues,
        metricsRef.current.offsets,
        metricsRef.current.totalPx,
      );
      const nextFrac =
        curIdx + 1 < length
          ? fractionForCueIndex(
              curIdx + 1,
              cues,
              metricsRef.current.offsets,
              metricsRef.current.totalPx,
            )
          : 1;
      const deltaFrac = Math.max(1e-4, nextFrac - fractionRef.current);
      const waitMs = Math.max(1, Math.ceil(deltaFrac * totalMs));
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
  }, [
    playing,
    wpm,
    cues,
    length,
    measureCues,
    applyVisualPosition,
    flushProgress,
    setFractionImmediate,
  ]);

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
  }, [recordingStream, fullscreen]);

  const jump = (to: number) => {
    lastFrameRef.current = null;
    setPlaying(false);
    const targetIdx = Math.min(Math.max(0, length - 1), Math.max(0, to));
    const frac = fractionForCueIndex(
      targetIdx,
      cues,
      metricsRef.current.offsets,
      metricsRef.current.totalPx,
    );
    setFractionImmediate(frac);
  };

  const nudgeByPixels = (deltaPx: number) => {
    if (length === 0) return;
    const totalPx = Math.max(24, metricsRef.current.totalPx);
    setFractionImmediate(fractionRef.current + deltaPx / totalPx);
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
  }, [fullscreen]);

  // While the prompter is scrolling (or dragged / recording / fullscreen) the page itself stays still
  useLockDocumentScroll(playing || Boolean(isRecording) || fullscreen);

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
    if (drag.wasPlaying && fractionRef.current < 1) {
      setPlaying(true);
    }
  };

  const adjustWpm = (delta: number) => {
    const nextWpm = Math.max(60, Math.min(210, wpm + delta));
    if (nextWpm !== wpm && playing) flushProgress();
    wpmRef.current = nextWpm;
    setWpm(nextWpm);
  };

  const togglePlaying = () => {
    if (playing) {
      flushProgress();
      setPlaying(false);
    } else {
      if (fractionRef.current >= 1) setFractionImmediate(0);
      setPlaying(true);
    }
  };

  const viewportContent = (
    <>
      {cameraVisible && (
        <>
          <video
            ref={videoRef}
            aria-label={t.cameraPreview}
            autoPlay
            muted
            playsInline
            className="absolute inset-0 -z-20 size-full -scale-x-100 object-contain opacity-55"
          />
          <div
            className="pointer-events-none absolute inset-0 -z-10 bg-black/45"
            aria-hidden="true"
          />
        </>
      )}

      {!fullscreen && (
        <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-20 flex justify-center px-3">
          <p className="rounded-full bg-black/55 px-3 py-0.5 text-[11px] font-medium text-white/80 backdrop-blur-sm tabular-nums">
            {t.step} {Math.min(length, index + 1)} / {length}
          </p>
        </div>
      )}

      {/* Eye-line guide near camera */}
      <div
        className={
          fullscreen
            ? "pointer-events-none absolute inset-x-6 top-[calc(env(safe-area-inset-top,0px)+8px)] z-10 h-px bg-white/15 sm:inset-x-10 sm:top-[calc(env(safe-area-inset-top,0px)+8px)]"
            : "pointer-events-none absolute inset-x-4 top-[6px] z-10 h-px bg-white/15 sm:top-[8px]"
        }
        aria-hidden="true"
      />

      <div
        className={mirrored ? "h-full w-full -scale-x-100" : "h-full w-full"}
        data-testid="speech-text"
      >
        <div
          ref={trackRef}
          data-testid="speech-track"
          className={
            fullscreen
              ? "mx-auto flex w-full max-w-[34ch] flex-col gap-6 px-5 pt-[calc(env(safe-area-inset-top,0px)+12px)] pb-[45dvh] text-center will-change-transform [-webkit-text-size-adjust:100%] [text-size-adjust:100%] sm:px-10 sm:pt-[calc(env(safe-area-inset-top,0px)+12px)]"
              : "mx-auto flex w-full max-w-[52ch] flex-col gap-5 px-6 pt-2.5 pb-[260px] text-center will-change-transform [-webkit-text-size-adjust:100%] [text-size-adjust:100%] sm:px-8 sm:pt-3 sm:pb-[320px]"
          }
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
              style={{
                fontSize: effectiveSize,
                lineHeight: 1.375,
                WebkitTextSizeAdjust: "100%",
                textSizeAdjust: "100%",
              }}
            >
              {item.text}
            </p>
          ))}
        </div>
      </div>

      {fullscreen && (
        <div className="absolute inset-x-0 bottom-3 z-30 flex items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <p className="rounded-full border border-white/15 bg-black/70 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur-sm tabular-nums">
              {t.step} {Math.min(length, index + 1)} / {length}
            </p>
            <p className="hidden rounded-full border border-white/15 bg-black/70 px-3 py-1 text-xs font-medium text-white/75 backdrop-blur-sm tabular-nums sm:block">
              {wpm} {t.speedShort}
            </p>
          </div>
          <button
            type="button"
            data-testid="teleprompter-fullscreen-exit"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={exitFullscreen}
            aria-label={t.exitFullscreen}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-black/80 px-4 text-sm font-medium text-white backdrop-blur-sm transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <Minimize2 className="size-4" aria-hidden="true" />
            <span>{t.exitFullscreen}</span>
          </button>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 z-20 h-1 bg-white/10">
        <div ref={progressBarRef} className="h-full bg-peach" />
      </div>
    </>
  );

  if (fullscreen) {
    return (
      <section
        className="fixed inset-0 z-50 flex h-[100dvh] w-full max-w-full flex-col overflow-hidden bg-black text-white"
        data-testid="speech-reader"
        data-fullscreen="true"
        data-aspect-ratio={aspect}
      >
        <div
          data-testid="speech-viewport"
          data-aspect={aspect}
          className="relative isolate min-h-0 flex-1 w-full max-w-full touch-none overscroll-none [overscroll-behavior:none] select-none overflow-hidden [-webkit-text-size-adjust:100%] [text-size-adjust:100%] bg-black text-white"
          ref={current}
          tabIndex={-1}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
        >
          {viewportContent}
        </div>

        <div className="z-30 flex w-full max-w-full flex-wrap items-center justify-center gap-2 border-t border-white/15 bg-black/90 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm">
          <button
            type="button"
            onClick={togglePlaying}
            className="inline-flex h-11 min-w-[132px] cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-black transition-opacity hover:opacity-90"
          >
            {playing ? (
              <Pause className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
            {recording?.active
              ? playing
                ? t.pauseText
                : t.resumeText
              : playing
                ? t.pause
                : t.play}
          </button>
          <button
            type="button"
            aria-label={t.reset}
            title={t.reset}
            onClick={() => jump(0)}
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
          </button>
          <div className="inline-flex h-11 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-1.5">
            <button
              type="button"
              aria-label={t.slower}
              onClick={() => adjustWpm(-10)}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15"
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>
            <span className="px-1.5 text-xs font-medium text-white tabular-nums">
              {wpm} {t.speedShort}
            </span>
            <button
              type="button"
              aria-label={t.faster}
              onClick={() => adjustWpm(10)}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </div>
          <div className="inline-flex h-11 items-center gap-1 rounded-full border border-white/20 bg-white/10 px-1.5">
            <button
              type="button"
              aria-label={t.smallerText}
              onClick={() => setFullscreenSize((s) => Math.max(24, s - 4))}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15"
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>
            <span className="px-1.5 text-xs font-medium text-white tabular-nums">
              {effectiveSize}px
            </span>
            <button
              type="button"
              aria-label={t.largerText}
              onClick={() => setFullscreenSize((s) => Math.min(MAX_TEXT_SIZE, s + 4))}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-white hover:bg-white/15"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            aria-pressed={mirrored}
            onClick={() => setMirrored(!mirrored)}
            className={
              mirrored
                ? "inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 text-sm font-medium text-black"
                : "inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/20"
            }
          >
            <FlipHorizontal className="size-4" aria-hidden="true" />
            <span>{t.mirror}</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="min-w-0 space-y-4" data-testid="speech-reader" data-aspect-ratio={aspect}>
      <div
        data-testid="speech-viewport"
        data-aspect={aspect}
        className={
          "sticky top-0 z-20 isolate " +
          (aspect === "16:9"
            ? "aspect-video w-full min-h-[210px] max-h-[420px] touch-none overscroll-none [overscroll-behavior:none] select-none overflow-hidden rounded-2xl [-webkit-text-size-adjust:100%] [text-size-adjust:100%] border border-white/15 bg-[#151515] text-white sm:max-h-[460px]"
            : "h-[38svh] min-h-[260px] max-h-[420px] touch-none overscroll-none [overscroll-behavior:none] select-none overflow-hidden rounded-2xl [-webkit-text-size-adjust:100%] [text-size-adjust:100%] border border-white/15 bg-[#151515] text-white sm:h-[44svh] sm:max-h-[460px]")
        }
        ref={current}
        tabIndex={-1}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        {viewportContent}
      </div>

      {aspect === "16:9" && (
        <p
          className="text-center text-xs text-muted-foreground"
          data-testid="teleprompter-frame-hint"
        >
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
          onClick={togglePlaying}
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
            min={MIN_TEXT_SIZE}
            max={44}
            step={2}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          type="button"
          variant={mirrored ? "secondary" : "outline"}
          className="h-11 rounded-full px-5"
          aria-pressed={mirrored}
          onClick={() => setMirrored(!mirrored)}
        >
          <FlipHorizontal aria-hidden /> {t.mirror}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 rounded-full px-5"
          data-testid="teleprompter-fullscreen-btn"
          aria-pressed={fullscreen}
          onClick={enterFullscreen}
        >
          <Maximize2 aria-hidden /> {t.fullscreen}
        </Button>
      </div>
    </section>
  );
}
