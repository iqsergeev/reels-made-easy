import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { VIDEO_PREVIEW_TIME, videoPreviewSrc } from "@/lib/video-preview";
import { capturePosterFrame } from "@/lib/reel-poster";
import { cn } from "@/lib/utils";

const SKELETON_MAX_MS = 8000;

/**
 * Превью готового ролика.
 *
 * Есть постер (JPEG первого кадра, 0026) - показываем картинку сразу, а видео не грузим
 * до нажатия (preload="none"): карточки в «Библиотеке» появляются без ожидания видео.
 * Постера нет - как раньше: фрагмент #t= и seek после metadata (без этого Safari на телефоне
 * часто оставляет чёрный кадр), а первый кадр один раз снимаем в JPEG и отдаём в onPoster,
 * чтобы в следующий раз был постер. Пока кадра нет - серый «скелет» с пульсацией.
 */
export function ReadyReelPreview({
  src,
  className,
  controls = true,
  autoPlay = false,
  poster,
  onPoster,
}: {
  src: string;
  className?: string;
  /** В Студии — с пультиком; в сетке календаря только превью. */
  controls?: boolean;
  /** Окно просмотра: сразу запустить (без звука - так iPhone разрешает автозапуск, звук включается на пульте). */
  autoPlay?: boolean;
  /** Готовая картинка первого кадра: постер с сервера или локальный кадр, пока видео грузится. */
  poster?: string | undefined;
  /** Постера нет: первый кадр в JPEG (data URL), один раз - чтобы сохранить на сервере. */
  onPoster?: ((dataUrl: string) => void) | undefined;
}) {
  const thumb = !autoPlay;
  const posterFirst = thumb && Boolean(poster);
  const capture = thumb && !poster && Boolean(onPoster);
  const [ready, setReady] = useState(false);
  const captured = useRef(false);

  // Постер - обычная картинка: «скелет» снимаем, когда она загрузилась.
  // Без постера iPhone может не грузить видео до нажатия - пульсацию не держим дольше 8 секунд.
  useEffect(() => {
    setReady(false);
    if (!thumb) return;
    const stop = window.setTimeout(() => setReady(true), SKELETON_MAX_MS);
    if (!posterFirst || !poster || typeof Image === "undefined") return () => window.clearTimeout(stop);
    const img = new Image();
    let alive = true;
    img.onload = img.onerror = () => {
      if (alive) setReady(true);
    };
    img.src = poster;
    return () => {
      alive = false;
      window.clearTimeout(stop);
    };
  }, [poster, posterFirst, thumb, src]);

  const grab = useCallback(
    (video: HTMLVideoElement) => {
      if (!capture || captured.current || video.readyState < 2) return;
      captured.current = true;
      const dataUrl = capturePosterFrame(video);
      if (dataUrl) onPoster?.(dataUrl);
    },
    [capture, onPoster],
  );

  const showFirstFrame = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      const video = event.currentTarget;
      if (video.currentTime < VIDEO_PREVIEW_TIME) {
        try {
          video.currentTime = VIDEO_PREVIEW_TIME;
        } catch {
          // Not seekable yet in some browsers; the #t= fragment still applies.
        }
      }
    },
    [],
  );

  const onLoadedData = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      setReady(true);
      const video = event.currentTarget;
      if (video.currentTime >= VIDEO_PREVIEW_TIME && !video.seeking) grab(video);
    },
    [grab],
  );

  const onSeeked = useCallback((event: SyntheticEvent<HTMLVideoElement>) => grab(event.currentTarget), [grab]);

  // Без пульта (календарь): тап по превью — пуск/пауза без звука.
  const togglePlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.paused) void video.play().catch(() => {});
    else video.pause();
  }, []);

  const unmuteOnPlay = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    event.currentTarget.muted = false;
  }, []);

  return (
    <video
      src={posterFirst ? src : videoPreviewSrc(src)}
      poster={poster}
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
      onPlay={controls && !autoPlay ? unmuteOnPlay : undefined}
      onClick={controls ? undefined : togglePlay}
      loop={!controls}
      data-reel-thumb={thumb ? "" : undefined}
      data-loaded={thumb && ready ? "1" : undefined}
      className={cn("size-full object-cover", thumb && !ready && "animate-pulse bg-muted", className)}
    />
  );
}
