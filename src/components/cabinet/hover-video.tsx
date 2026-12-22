import { useEffect, useRef, useState, type RefObject } from "react";
import { VIDEO_PREVIEW_TIME, sameVideoFile, videoPreviewSrc } from "@/lib/video-preview";
import { resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";

/** Мышь с наведением (десктоп) и без «уменьшенной анимации»: только там превью играет по наведению. */
export function canHoverPlay(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return (
    window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Элемент рядом с экраном (запас 300px): до этого видео не трогаем, чтобы сетка не качала все ролики сразу.
 * Нет IntersectionObserver (старые браузеры, тесты) - считаем, что уже рядом.
 */
export function useNearViewport(ref: RefObject<Element | null>, enabled = true): boolean {
  const [near, setNear] = useState(() => !enabled || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !enabled) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near, enabled, ref]);
  return near;
}

/** Запустить превью без звука по наведению: кадр не мигает, пока видео не пошло. */
export function startHoverPlay(video: HTMLVideoElement | null) {
  if (!video) return;
  video.muted = true;
  // Без нативного loop: в Safari он на стыке сбрасывает видеослой и карточка моргает. Цикл - через seamlessLoopTick.
  video.loop = false;
  void video.play().catch(() => undefined);
}

/** Остановить превью и вернуть первый кадр. */
export function stopHoverPlay(video: HTMLVideoElement | null, resetTo = 0) {
  if (!video) return;
  video.pause();
  try {
    video.currentTime = resetTo;
  } catch {
    // Видео ещё не загружено - сбрасывать нечего.
  }
}

/** За сколько секунд до конца перематываем на начало: кадр ещё на экране, слой не сбрасывается. */
export const LOOP_SEEK_LEAD = 0.25;

/** Бесшовный цикл: перемотка на старт до события ended, без load() и без смены src. */
export function seamlessLoopTick(video: HTMLVideoElement | null, startAt = 0) {
  if (!video || video.paused) return;
  const d = video.duration;
  if (!Number.isFinite(d) || d <= 0) return;
  if (video.currentTime >= d - LOOP_SEEK_LEAD) {
    try {
      video.currentTime = startAt;
    } catch {
      // ignore
    }
  }
}

/** ended всё-таки случился (короткий ролик, редкий timeupdate): тихо продолжаем с начала. */
export function restartAfterEnded(video: HTMLVideoElement | null, startAt = 0) {
  if (!video) return;
  try {
    video.currentTime = startAt;
  } catch {
    // ignore
  }
  void video.play().catch(() => undefined);
}

/**
 * Держит первую рабочую ссылку на тот же файл: подписанная ссылка меняется при каждом опросе списка,
 * а новая src у <video> - это перезагрузка и чёрная вспышка.
 */
export function useStableVideoSrc(src: string): string {
  const ref = useRef(src);
  if (!sameVideoFile(ref.current, src)) ref.current = src;
  return ref.current;
}

/**
 * Маленькая миниатюра видео в списке: первый кадр (#t=0.1), грузится лениво, по наведению мыши играет без звука.
 * На телефоне и планшете наведения нет - остаётся кадр.
 */
export function HoverVideoThumb({
  src,
  poster,
  previewTime = VIDEO_PREVIEW_TIME,
  className,
}: {
  src: string;
  poster?: string | undefined;
  previewTime?: number | undefined;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const near = useNearViewport(ref, true);
  const stableSrc = useStableVideoSrc(resolveBrowserVideoUrl(src));
  const stablePoster = useStableVideoSrc(poster ?? "") || undefined;
  const videoSrc = near ? (stablePoster ? stableSrc : videoPreviewSrc(stableSrc, previewTime)) : undefined;

  if (stablePoster) {
    return (
      <span className={cn("relative block size-full overflow-hidden", className)}>
        <img
          src={stablePoster}
          alt=""
          loading="lazy"
          decoding="async"
          data-testid="video-poster-img"
          className="size-full object-cover"
        />
        <video
          ref={ref}
          src={videoSrc}
          poster={stablePoster}
          muted
          playsInline
          preload={playing ? "auto" : "none"}
          className={cn(
            "absolute inset-0 size-full object-cover transition-opacity duration-150",
            playing ? "opacity-100" : "opacity-0",
          )}
          onPointerEnter={(e) => {
            if (e.pointerType === "touch" || !canHoverPlay()) return;
            setPlaying(true);
            startHoverPlay(ref.current);
          }}
          onPointerLeave={() => {
            setPlaying(false);
            stopHoverPlay(ref.current, previewTime);
          }}
          onTimeUpdate={() => seamlessLoopTick(ref.current, previewTime)}
          onEnded={() => restartAfterEnded(ref.current, previewTime)}
          data-hover-video=""
        />
      </span>
    );
  }

  return (
    <video
      ref={ref}
      src={videoSrc}
      muted
      playsInline
      preload={near ? "metadata" : "none"}
      className={cn("size-full object-cover", className)}
      onPointerEnter={(e) => {
        if (e.pointerType === "touch" || !canHoverPlay()) return;
        startHoverPlay(ref.current);
      }}
      onPointerLeave={() => stopHoverPlay(ref.current, previewTime)}
      onTimeUpdate={() => seamlessLoopTick(ref.current, previewTime)}
      onEnded={() => restartAfterEnded(ref.current, previewTime)}
      data-hover-video=""
    />
  );
}
