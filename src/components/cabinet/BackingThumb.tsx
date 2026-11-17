import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from "react";
import { Film } from "lucide-react";
import { VIDEO_PREVIEW_TIME, videoPreviewSrc } from "@/lib/video-preview";
import { capturePosterFrame } from "@/lib/reel-poster";
import { useBackingPosterSaver } from "@/lib/use-backing-poster";
import { cn } from "@/lib/utils";

const SKELETON_MAX_MS = 8000;

export type BackingThumbSource = {
  path?: string | undefined;
  url: string;
  posterUrl?: string | undefined;
  fallbackPosterUrl?: string | undefined;
};

/**
 * Плитка подложки (0030). Есть превью - сразу картинка (~20 КБ), видео не грузим: оно
 * откроется в окне просмотра. Превью нет - кадр берём из самого видео (preload=metadata,
 * #t= и перемотка - иначе Safari оставляет пустой кадр), один раз снимаем JPEG и
 * отправляем на сервер. Пока кадра нет - серая пульсация; видео не читается - кадр
 * готового ролика из этой подложки или значок, но не пустой серый квадрат.
 */
export function BackingThumb({
  backing,
  className,
  save = true,
}: {
  backing: BackingThumbSource;
  className?: string | undefined;
  /** false - только показать (например, локальный файл до сохранения). */
  save?: boolean;
}) {
  const poster = backing.posterUrl || undefined;
  const onPoster = useBackingPosterSaver(save ? backing.path : undefined, Boolean(poster));
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const captured = useRef(false);
  const remote = /^https?:/i.test(backing.url);

  useEffect(() => {
    setReady(false);
    setFailed(false);
    captured.current = false;
    const stop = window.setTimeout(() => setReady(true), SKELETON_MAX_MS);
    return () => window.clearTimeout(stop);
  }, [backing.url, poster]);

  const grab = useCallback(
    (video: HTMLVideoElement) => {
      if (!onPoster || captured.current || video.readyState < 2) return;
      captured.current = true;
      const dataUrl = capturePosterFrame(video);
      if (dataUrl) onPoster(dataUrl);
    },
    [onPoster],
  );

  const onMeta = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.currentTime < VIDEO_PREVIEW_TIME) {
      try {
        video.currentTime = VIDEO_PREVIEW_TIME;
      } catch {
        // Ещё нельзя перемотать - фрагмент #t= всё равно сработает.
      }
    }
  }, []);

  const onData = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      setReady(true);
      const video = event.currentTarget;
      if (video.currentTime >= VIDEO_PREVIEW_TIME && !video.seeking) grab(video);
    },
    [grab],
  );

  const skeleton = !ready && "animate-pulse bg-muted";
  const fallback = backing.fallbackPosterUrl;

  if (poster) {
    return (
      <img
        src={poster}
        alt=""
        decoding="async"
        data-backing-thumb="poster"
        data-loaded={ready ? "1" : undefined}
        onLoad={() => setReady(true)}
        onError={() => setReady(true)}
        className={cn("size-full object-cover", skeleton, className)}
      />
    );
  }

  if (failed) {
    return fallback ? (
      <img src={fallback} alt="" decoding="async" data-backing-thumb="fallback" data-loaded="1" className={cn("size-full object-cover", className)} />
    ) : (
      <span data-backing-thumb="none" data-loaded="1" className={cn("flex size-full items-center justify-center bg-muted text-muted-foreground", className)}>
        <Film className="size-6" aria-hidden="true" />
      </span>
    );
  }

  return (
    <video
      src={videoPreviewSrc(backing.url)}
      // Пока видео грузится, кадр готового ролика лучше пустоты.
      poster={fallback}
      muted
      playsInline
      preload="metadata"
      // Снять кадр в canvas можно только с CORS (хранилище его отдаёт); локальному blob: не нужно.
      crossOrigin={onPoster && remote ? "anonymous" : undefined}
      onLoadedMetadata={onMeta}
      onLoadedData={onData}
      onSeeked={onPoster ? (e) => grab(e.currentTarget) : undefined}
      onError={() => {
        setFailed(true);
        setReady(true);
      }}
      data-backing-thumb="video"
      data-loaded={ready ? "1" : undefined}
      className={cn("size-full object-cover", skeleton, className)}
    />
  );
}
