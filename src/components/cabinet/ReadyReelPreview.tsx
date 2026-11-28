import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { VIDEO_PREVIEW_RETRY_TIME, VIDEO_PREVIEW_TIME, videoPreviewSrc } from "@/lib/video-preview";
import { capturePosterFrame, posterImageLooksBlack } from "@/lib/reel-poster";
import { cn } from "@/lib/utils";

const SKELETON_MAX_MS = 8000;

/**
 * Превью готового ролика.
 *
 * Есть постер (JPEG кадра, 0026) - показываем его картинкой поверх видео (так iPhone
 * не оставляет чёрный кадр с большой кнопкой Play). Видео до нажатия не грузим (preload="none").
 * Постер сломался, истёк или оказался чёрным - как без постера.
 * Постера нет: фрагмент #t=0.1 и seek после metadata (без этого Safari на телефоне
 * часто оставляет чёрный кадр); если кадр ещё чёрный - пробуем 0.5 с. Первый годный
 * кадр один раз снимаем в JPEG и отдаём в onPoster. Пока кадра нет - заглушка с хуком,
 * не чёрный прямоугольник.
 */
export function ReadyReelPreview({
  src,
  className,
  controls = true,
  autoPlay = false,
  poster,
  onPoster,
  fallbackTitle,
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
}) {
  const thumb = !autoPlay;
  const [posterOk, setPosterOk] = useState(Boolean(poster));
  const posterFirst = thumb && Boolean(poster) && posterOk;
  const capture = thumb && !posterFirst && Boolean(onPoster);
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const captured = useRef(false);
  const retried = useRef(false);

  useEffect(() => {
    setPosterOk(Boolean(poster));
    setReady(false);
    setPlaying(false);
    captured.current = false;
    retried.current = false;
  }, [poster, src]);

  // Постер - обычная картинка: «скелет» снимаем, когда она загрузилась и не чёрная.
  // Без постера iPhone может не грузить видео до нажатия - пульсацию не держим дольше 8 секунд.
  useEffect(() => {
    if (!thumb) return;
    const stop = window.setTimeout(() => setReady(true), SKELETON_MAX_MS);
    return () => window.clearTimeout(stop);
  }, [thumb, src, poster, posterOk]);

  const onPosterImg = useCallback((event: SyntheticEvent<HTMLImageElement>) => {
    const src = event.currentTarget.currentSrc || event.currentTarget.src;
    const probe = new Image();
    let alive = true;
    probe.crossOrigin = "anonymous";
    probe.onload = () => {
      if (!alive) return;
      if (posterImageLooksBlack(probe)) setPosterOk(false);
      else setReady(true);
    };
    probe.onerror = () => {
      if (alive) setReady(true);
    };
    probe.src = src;
  }, []);

  const grab = useCallback(
    (video: HTMLVideoElement) => {
      if (!capture || captured.current || video.readyState < 2) return;
      const dataUrl = capturePosterFrame(video);
      if (!dataUrl) return;
      captured.current = true;
      onPoster?.(dataUrl);
    },
    [capture, onPoster],
  );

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

  const onLoadedData = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      setReady(true);
      const video = event.currentTarget;
      if (video.currentTime >= VIDEO_PREVIEW_TIME && !video.seeking) grab(video);
    },
    [grab],
  );

  const onSeeked = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      const video = event.currentTarget;
      if (captured.current) return;
      const snapped = capture ? capturePosterFrame(video) : "ok";
      if (!snapped && !retried.current) {
        retried.current = true;
        try {
          video.currentTime = VIDEO_PREVIEW_RETRY_TIME;
        } catch {
          // ignore
        }
        return;
      }
      if (snapped && snapped !== "ok") {
        captured.current = true;
        onPoster?.(snapped);
      }
    },
    [capture, onPoster],
  );

  // Без пульта (календарь, чат): тап по превью — пуск/пауза без звука.
  const togglePlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  }, []);

  const unmuteOnPlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    event.currentTarget.muted = false;
  }, []);

  const showFallback = thumb && !posterFirst && !ready;
  const showPosterImg = thumb && posterFirst && Boolean(poster) && !playing;

  return (
    <span className={cn("relative block size-full", className)}>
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
          className="absolute inset-0 z-[1] size-full object-cover"
          data-reel-poster=""
        />
      )}
      <video
        src={posterFirst ? src : videoPreviewSrc(src)}
        poster={posterFirst ? poster : undefined}
        muted
        playsInline
        preload={posterFirst ? "none" : "metadata"}
        // Снять кадр в canvas можно только с CORS (хранилище его отдаёт).
        crossOrigin={capture ? "anonymous" : undefined}
        controls={controls}
        autoPlay={autoPlay}
        onLoadedMetadata={autoPlay || posterFirst ? undefined : showFirstFrame}
        onLoadedData={thumb ? onLoadedData : undefined}
        onSeeked={capture ? onSeeked : undefined}
        onPlay={(event) => {
          setPlaying(true);
          if (controls && !autoPlay) unmuteOnPlay(event);
        }}
        onPause={() => setPlaying(false)}
        onClick={controls ? undefined : togglePlay}
        loop={!controls}
        data-reel-thumb={thumb ? "" : undefined}
        data-loaded={thumb && ready ? "1" : undefined}
        className={cn("size-full object-cover", thumb && !ready && !showPosterImg && "animate-pulse bg-muted")}
      />
    </span>
  );
}
