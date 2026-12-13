import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type LandingMediaProps = {
  /** CSS aspect-ratio, например «9/16» или «886/1920». */
  ratio: string;
  className?: string;
  children: ReactNode;
};

/**
 * Слот под фото или видео на лендинге: место в вёрстке занято сразу,
 * даже пока файл ещё грузится. Иначе Safari рисует медиа с нулевой
 * высоты и сдвигает текст вниз (CLS).
 *
 * Видео внутри играет только пока слот рядом с экраном: на странице их восемь,
 * и одновременное декодирование всех давало подёргивания при прокрутке.
 */
export function LandingMedia({ ratio, className, children }: LandingMediaProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const videos = Array.from(root.querySelectorAll("video"));
    if (!videos.length) return;
    const reduce =
      typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const video = entry.target as HTMLVideoElement;
          if (entry.isIntersecting && !reduce) void video.play()?.catch(() => {});
          else video.pause();
        }
      },
      { rootMargin: "200px 0px", threshold: 0 },
    );
    for (const v of videos) io.observe(v);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className={cn("relative overflow-hidden bg-muted", className)} style={{ aspectRatio: ratio }}>
      <div className="absolute inset-0 [&>img]:h-full [&>img]:w-full [&>img]:object-cover [&>video]:h-full [&>video]:w-full [&>video]:object-cover">
        {children}
      </div>
    </div>
  );
}
