import { useEffect, useRef, useState, type RefObject } from "react";
import { VIDEO_PREVIEW_TIME, videoPreviewSrc } from "@/lib/video-preview";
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
  video.loop = true;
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
  const near = useNearViewport(ref, true);
  const videoSrc = near ? (poster ? src : videoPreviewSrc(src, previewTime)) : undefined;
  return (
    <video
      ref={ref}
      src={videoSrc}
      poster={poster}
      muted
      playsInline
      loop
      preload={near ? "metadata" : "none"}
      className={cn("size-full object-cover", className)}
      onPointerEnter={(e) => {
        if (e.pointerType === "touch" || !canHoverPlay()) return;
        startHoverPlay(ref.current);
      }}
      onPointerLeave={() => stopHoverPlay(ref.current, previewTime)}
      data-hover-video=""
    />
  );
}
