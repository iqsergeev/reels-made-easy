import { useEffect, useRef, useState, type RefObject, type ReactNode } from "react";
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
 */
export function LandingMedia({ ratio, className, children }: LandingMediaProps) {
  return (
    <div
      className={cn("relative overflow-hidden bg-muted", className)}
      style={{ aspectRatio: ratio }}
    >
      <div className="absolute inset-0 [&>img]:h-full [&>img]:w-full [&>img]:object-cover [&>video]:h-full [&>video]:w-full [&>video]:object-cover">
        {children}
      </div>
    </div>
  );
}

// Только видимые элементы: у мобильных дублей с display:none площадь пересечения нулевая.
function useOnScreen(ref: RefObject<Element | null>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const target = ref.current;
    if (!target) return;
    if (!("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setVisible(
          Boolean(entry?.isIntersecting &&
            entry.intersectionRect.width > 0 &&
            entry.intersectionRect.height > 0),
        );
      },
      { threshold: [0, 0.001] },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [ref]);
  return visible;
}

export function DeferredVideo({
  src,
  poster,
  className,
  width,
  height,
}: {
  src: string;
  poster: string;
  className?: string;
  width?: number;
  height?: number;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const visible = useOnScreen(ref);
  const [attached, setAttached] = useState(false);
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (!window.matchMedia) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setManual(motion.matches);
    update();
    motion.addEventListener?.("change", update);
    return () => motion.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    if (visible) setAttached(true);
  }, [visible]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !attached) return;
    let active = true;
    const update = () => {
      if (!visible || document.hidden || manual) {
        video.pause();
        return;
      }
      void video.play().catch((error) => {
        // Например, режим энергосбережения iOS запрещает автозапуск.
        if (active && error?.name === "NotAllowedError") setManual(true);
      });
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", update);
    };
  }, [attached, visible, manual]);

  return (
    <video
      ref={ref}
      src={attached ? src : undefined}
      poster={attached ? poster : undefined}
      width={width}
      height={height}
      preload="none"
      playsInline
      muted
      loop
      controls={manual}
      className={className}
    />
  );
}

export function DeferredMosaic({ src }: { src: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useOnScreen(ref);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (visible) setLoaded(true);
  }, [visible]);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-landing-loan="bg"
      className="gallery-wall-bg absolute inset-0 -z-20"
      style={{
        backgroundImage: loaded ? `url(${src})` : undefined,
        animationPlayState: visible ? "running" : "paused",
      }}
    />
  );
}
