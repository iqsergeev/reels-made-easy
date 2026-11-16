import { useCallback, type SyntheticEvent } from "react";
import { VIDEO_PREVIEW_TIME, videoPreviewSrc } from "@/lib/video-preview";
import { cn } from "@/lib/utils";

/**
 * Первый кадр готового ролика: фрагмент #t= и seek после metadata.
 * Без этого Safari на телефоне часто оставляет чёрный кадр.
 */
export function ReadyReelPreview({
  src,
  className,
  controls = true,
  autoPlay = false,
  poster,
}: {
  src: string;
  className?: string;
  /** В Студии — с пультиком; в сетке календаря только превью. */
  controls?: boolean;
  /** Окно просмотра: сразу запустить (без звука - так iPhone разрешает автозапуск, звук включается на пульте). */
  autoPlay?: boolean;
  /** Локальный первый кадр, пока видео ещё грузится. */
  poster?: string | undefined;
}) {
  const showFirstFrame = useCallback((event: SyntheticEvent<HTMLVideoElement>) => {
    const video = event.currentTarget;
    if (video.currentTime < VIDEO_PREVIEW_TIME) {
      try {
        video.currentTime = VIDEO_PREVIEW_TIME;
      } catch {
        // Not seekable yet in some browsers; the #t= fragment still applies.
      }
    }
  }, []);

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
      src={videoPreviewSrc(src)}
      poster={poster}
      muted
      playsInline
      preload="metadata"
      controls={controls}
      autoPlay={autoPlay}
      onLoadedMetadata={autoPlay ? undefined : showFirstFrame}
      onPlay={controls && !autoPlay ? unmuteOnPlay : undefined}
      onClick={controls ? undefined : togglePlay}
      loop={!controls}
      className={cn("size-full object-cover", className)}
    />
  );
}
