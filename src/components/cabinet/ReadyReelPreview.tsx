import { useCallback, useEffect, useRef, useState, type PointerEvent, type SyntheticEvent } from "react";
import { VIDEO_POSTER_TIMES, VIDEO_PREVIEW_TIME, videoPreviewSrc } from "@/lib/video-preview";
import { inspectPosterFrame, posterImageLooksUnusable } from "@/lib/reel-poster";
import { canHoverPlay, restartAfterEnded, seamlessLoopTick, startHoverPlay, stopHoverPlay, useNearViewport } from "./hover-video";
import { mediaPathKey } from "@/lib/saved-video";
import { resolveBrowserStorageUrl, resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";

const SKELETON_MAX_MS = 8000;

/**
 * Превью готового ролика.
 *
 * Есть постер (JPEG кадра, 0026) - показываем его картинкой поверх видео (так iPhone
 * не оставляет чёрный кадр с большой кнопкой Play). Видео до нажатия не грузим (preload="none").
 * Постер сломался, истёк или оказался чёрным - как без постера.
 * Постера нет: фрагмент #t=0.1 и seek после metadata (без этого Safari на телефоне
 * часто оставляет чёрный кадр). Показывающее видео грузится БЕЗ CORS - так кадр виден в любом
 * браузере. Кадр для сохранения снимает отдельное скрытое видео с CORS (hook useRemotePoster):
 * пробуем 0.1, 0.5, 1 и 2 с, пока кадр не перестанет быть чёрным. Если оно не смогло,
 * превью всё равно работает. Пока кадра нет (или видео не загрузилось) - заглушка с хуком,
 * видео скрыто (у <video> иначе чёрный прямоугольник). Подписанная ссылка меняется при каждом
 * обновлении списка - пока путь файла тот же, держим первую рабочую, чтобы видео не перезагружалось.
 *
 * Пока кадр снимается (постера ещё нет), в карточке заглушка с хуком, а не «голое» видео: раньше у новых
 * роликов в это время был чёрный прямоугольник. Если все моменты оказались чёрными, заглушка остаётся,
 * а видео показывается, только когда оно играет (по наведению). Если canvas закрыт (видео без CORS) -
 * показываем само видео, как раньше. Файлы грузятся лениво: пока карточка далеко от экрана, ничего не качаем.
 * hoverPlay: на десктопе (мышь, без «уменьшенной анимации») ролик играет без звука по наведению и сбрасывается
 * на уходе курсора; на сенсорных экранах наведения нет - остаётся кадр, тап как раньше.
 */
/** Один раз снимает кадр отдельным скрытым видео с CORS. Любой сбой - тихо, без влияния на показ. */
type GiveUp = "black" | "blocked";

function useRemotePoster(
  src: string,
  enabled: boolean,
  onPoster: ((dataUrl: string) => void) | undefined,
  onGiveUp?: ((why: GiveUp) => void) | undefined,
) {
  const cb = useRef(onPoster);
  cb.current = onPoster;
  const giveUp = useRef(onGiveUp);
  giveUp.current = onGiveUp;
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    const video = document.createElement("video");
    let done = false;
    let timeIndex = 0;
    let times: number[] = [...VIDEO_POSTER_TIMES];
    let sawBlack = false;
    const finish = (why?: GiveUp) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      if (why) giveUp.current?.(why);
    };
    // Не успели за 15 секунд (медленная сеть): не считаем кадр чёрным, показываем видео как раньше.
    const timer = window.setTimeout(() => finish("blocked"), 15000);
    const seekTo = (time: number) => {
      try {
        video.currentTime = time;
      } catch {
        snap();
      }
    };
    const snap = () => {
      if (done) return;
      const res = inspectPosterFrame(video);
      if (res.kind === "ok") {
        finish();
        cb.current?.(res.dataUrl);
        return;
      }
      if (res.kind === "blocked") {
        finish("blocked");
        return;
      }
      sawBlack = true;
      timeIndex += 1;
      const next = times[timeIndex];
      if (next != null) seekTo(next);
      else finish(sawBlack ? "black" : "blocked");
    };
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";
    video.addEventListener("seeked", snap);
    video.addEventListener("loadeddata", () => {
      // Ролик с долгим чёрным началом: после фиксированных моментов пробуем четверть, середину и три четверти.
      const d = video.duration;
      if (Number.isFinite(d) && d > 3) times = [...times, ...[0.25, 0.5, 0.75].map((k) => Math.round(d * k * 100) / 100)];
      seekTo(times[0] ?? VIDEO_PREVIEW_TIME);
    });
    video.addEventListener("error", () => finish("blocked"));
    video.src = src;
    return () => finish();
  }, [src, enabled]);
}

export function ReadyReelPreview({
  src: inputSrc,
  className,
  controls = true,
  autoPlay = false,
  poster: inputPoster,
  onPoster,
  fallbackTitle,
  hoverPlay = false,
  fit = "cover",
}: {
  src: string;
  className?: string;
  /** В Студии — с пультиком; в сетке календаря и в чате только превью. */
  controls?: boolean;
  /** Окно просмотра: сразу запустить (без звука - так iPhone разрешает автозапуск, звук включается на пульте). */
  autoPlay?: boolean;
  /** Готовая картинка кадра: постер с сервера или локальный кадр, пока видео грузится. */
  poster?: string | undefined;
  /** Постера нет: кадр в JPEG (data URL), один раз - чтобы сохранить на сервере. */
  onPoster?: ((dataUrl: string) => void) | undefined;
  /** Текст на заглушке, если кадра ещё нет (обычно хук ролика). */
  fallbackTitle?: string | undefined;
  /** Десктоп: по наведению мыши ролик играет без звука, при уходе курсора встаёт на первый кадр. */
  hoverPlay?: boolean;
  fit?: "cover" | "contain";
}) {
  const rawSrc = resolveBrowserVideoUrl(inputSrc);
  const rawPoster = inputPoster ? resolveBrowserStorageUrl(inputPoster) : undefined;
  const thumb = !autoPlay;
  const wrapRef = useRef<HTMLSpanElement>(null);
  const near = useNearViewport(wrapRef, thumb);
  const hoverRef = useRef(false);
  const [gaveUp, setGaveUp] = useState<GiveUp | null>(null);
  // Ссылка перевыпущена, а файл тот же: оставляем рабочую, иначе видео грузится заново и кадр мигает.
  const [src, setSrc] = useState(rawSrc);
  const [failed, setFailed] = useState(false);
  const keyRef = useRef(mediaPathKey(rawSrc));
  useEffect(() => {
    const key = mediaPathKey(rawSrc);
    if (key !== keyRef.current || (failed && rawSrc !== src)) {
      keyRef.current = key;
      setSrc(rawSrc);
      setFailed(false);
    }
  }, [rawSrc, src, failed]);
  // То же для постера: подпись в его ссылке тоже меняется при каждом обновлении списка. Новая ссылка на тот же файл
  // не должна ни перезагружать картинку, ни сбрасывать «готово» (иначе кадр гаснет и вспыхивает при прокрутке).
  const [poster, setPoster] = useState(rawPoster);
  const posterKeyRef = useRef(rawPoster ? mediaPathKey(rawPoster) : "");
  const blackKeyRef = useRef("");
  const capturedSrcRef = useRef("");
  const [posterOk, setPosterOk] = useState(Boolean(rawPoster));
  useEffect(() => {
    const key = rawPoster ? mediaPathKey(rawPoster) : "";
    // Локально снятый кадр не затираем, пока это то же видео.
    if (poster?.startsWith("data:") && capturedSrcRef.current === mediaPathKey(src)) return;
    // Постер не загрузился (ссылка истекла) - берём свежую подпись; чёрный кадр заново не пробуем.
    if (key !== posterKeyRef.current || (!posterOk && rawPoster !== poster && blackKeyRef.current !== key)) {
      posterKeyRef.current = key;
      capturedSrcRef.current = "";
      setPoster(rawPoster);
    }
  }, [rawPoster, poster, posterOk, src]);
  const posterFirst = thumb && Boolean(poster) && posterOk;
  const canCapture = thumb && !posterFirst && Boolean(onPoster);
  const capture = canCapture && near;
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const retried = useRef(false);
  const onCaptured = useCallback(
    (dataUrl: string) => {
      setPoster(dataUrl);
      posterKeyRef.current = mediaPathKey(dataUrl);
      capturedSrcRef.current = mediaPathKey(src);
      setPosterOk(true);
      setReady(true);
      onPoster?.(dataUrl);
    },
    [onPoster, src],
  );
  useRemotePoster(src, capture, onPoster ? onCaptured : undefined, setGaveUp);

  useEffect(() => {
    setPosterOk(Boolean(poster));
    setReady(false);
    setPlaying(false);
    retried.current = false;
  }, [poster, src]);
  // Новый файл - снимаем кадр заново.
  useEffect(() => {
    setGaveUp(null);
  }, [src]);

  // Постер - обычная картинка: «скелет» снимаем, когда она загрузилась и не чёрная.
  // Без постера: если метаданные пришли, а кадр браузер не нарисовал (iPhone до нажатия) - через 8 секунд
  // убираем заглушку, видео остаётся с кнопкой просмотра. Если видео вообще не пришло - заглушка с хуком остаётся.
  useEffect(() => {
    if (!thumb) return;
    const stop = window.setTimeout(() => {
      const v = videoRef.current;
      if (posterFirst || (v && v.readyState >= 1)) setReady(true);
    }, SKELETON_MAX_MS);
    return () => window.clearTimeout(stop);
  }, [thumb, src, poster, posterOk, posterFirst]);

  const onVideoError = useCallback(() => {
    // Ссылка могла устареть или сеть мигнула: один повтор, дальше - заглушка с хуком.
    if (!retried.current) {
      retried.current = true;
      window.setTimeout(() => {
        const v = videoRef.current;
        if (v) v.load();
      }, 1500);
      return;
    }
    setFailed(true);
  }, []);

  const onPosterImg = useCallback((event: SyntheticEvent<HTMLImageElement>) => {
    const src = event.currentTarget.currentSrc || event.currentTarget.src;
    const probe = new Image();
    const key = posterKeyRef.current;
    const isCurrent = () => posterKeyRef.current === key;
    probe.crossOrigin = "anonymous";
    probe.onload = () => {
      if (!isCurrent()) return;
      if (posterImageLooksUnusable(probe)) {
        blackKeyRef.current = posterKeyRef.current;
        setPosterOk(false);
      }
      else setReady(true);
    };
    probe.onerror = () => {
      if (isCurrent()) setReady(true);
    };
    probe.src = src;
  }, []);

  const showFirstFrame = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.currentTime + 0.01 < VIDEO_PREVIEW_TIME) {
      try {
        video.currentTime = VIDEO_PREVIEW_TIME;
      } catch {
        // Not seekable yet in some browsers; the #t= fragment still applies.
      }
    }
  }, []);

  const onFrame = useCallback(() => setReady(true), []);

  // Без пульта (календарь, чат): тап по превью — пуск/пауза без звука.
  const togglePlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  }, []);

  const unmuteOnPlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    event.currentTarget.muted = false;
  }, []);

  // Кадр ещё снимается: вместо чёрного видео - заглушка (раньше у новых роликов тут был чёрный прямоугольник).
  const waitingFrame = canCapture && gaveUp === null;
  const blackOnly = canCapture && gaveUp === "black";
  const showFallback = thumb && !posterFirst && !playing && (waitingFrame || blackOnly || !ready || failed);
  const showPosterImg = thumb && posterFirst && Boolean(poster) && !playing;
  // У <video> до кадра чёрный фон: держим его скрытым, пока нет готового кадра или сверху лежит постер.
  const hideVideoFrame = thumb && !playing && (waitingFrame || blackOnly || !ready || showPosterImg);

  const hoverOn = hoverPlay && thumb && !controls;
  const onEnter = (event: PointerEvent<HTMLSpanElement>) => {
    if (!hoverOn || event.pointerType === "touch" || !canHoverPlay()) return;
    hoverRef.current = true;
    startHoverPlay(videoRef.current);
  };
  const onLeave = () => {
    if (!hoverOn || !hoverRef.current) return;
    hoverRef.current = false;
    stopHoverPlay(videoRef.current, posterFirst ? 0 : VIDEO_PREVIEW_TIME);
  };

  return (
    <span
      ref={wrapRef}
      className={cn("relative block size-full bg-muted", className)}
      onPointerEnter={hoverOn ? onEnter : undefined}
      onPointerLeave={hoverOn ? onLeave : undefined}
    >
      {showFallback && (
        <span
          className="absolute inset-0 z-[1] flex items-center justify-center bg-muted px-3 text-center"
          data-reel-fallback=""
        >
          {fallbackTitle ? (
            <span className="line-clamp-6 text-[13px] font-semibold leading-snug text-foreground">
              {fallbackTitle}
            </span>
          ) : (
            <span className="size-10 rounded-full border border-border/80 bg-background/70" aria-hidden="true" />
          )}
        </span>
      )}
      {showPosterImg && poster && (
        <img
          src={poster}
          alt=""
          decoding="async"
          onLoad={onPosterImg}
          onError={() => setPosterOk(false)}
          className={cn("pointer-events-none absolute inset-0 z-[1] size-full", fit === "contain" ? "object-contain" : "object-cover")}
          data-reel-poster=""
        />
      )}
      <video
        ref={videoRef}
        src={posterFirst ? src : videoPreviewSrc(src)}
        poster={posterFirst ? poster : undefined}
        muted
        playsInline
        preload={posterFirst || !near || waitingFrame ? "none" : "metadata"}
        controls={controls}
        autoPlay={autoPlay}
        onLoadedMetadata={autoPlay || posterFirst ? undefined : showFirstFrame}
        onLoadedData={thumb ? onFrame : undefined}
        onSeeked={thumb ? onFrame : undefined}
        onError={onVideoError}
        onPlay={(event) => {
          // Наведение: постер убираем, когда кадр реально пошёл (onPlaying), иначе мелькнёт чёрный.
          if (!hoverRef.current) setPlaying(true);
          if (controls && !autoPlay) unmuteOnPlay(event);
        }}
        onPlaying={() => {
          if (hoverRef.current) setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onClick={controls ? undefined : hoverOn && canHoverPlay() ? undefined : togglePlay}
        loop={false}
        onTimeUpdate={controls ? undefined : () => seamlessLoopTick(videoRef.current, posterFirst ? 0 : VIDEO_PREVIEW_TIME)}
        onEnded={controls ? undefined : () => restartAfterEnded(videoRef.current, posterFirst ? 0 : VIDEO_PREVIEW_TIME)}
        data-reel-thumb={thumb ? "" : undefined}
        data-loaded={thumb && ready ? "1" : undefined}
        className={cn(
          "size-full",
          fit === "contain" ? "object-contain" : "object-cover",
          hideVideoFrame && "opacity-0",
          thumb && !ready && !showPosterImg && "animate-pulse bg-muted",
        )}
      />
    </span>
  );
}
