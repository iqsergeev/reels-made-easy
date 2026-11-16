import { useEffect, useRef } from "react";
import { useT } from "@/lib/cabinet-i18n";

/** Примеры подложек: свои ролики Александра, лежат в public/examples/podlozhka (H.264 540×960, без звука). */
export const BACKING_EXAMPLES = ["ex1", "ex2", "ex3", "ex4", "ex5"] as const;
const BASE = "/examples/podlozhka";

/** Ролик играет, только пока виден: экономим трафик и батарею на телефоне. */
function ExampleVideo({ name, caption }: { name: string; caption: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) {
          if (video.preload === "none") video.preload = "auto";
          void video.play().catch(() => undefined);
        } else video.pause();
      },
      { threshold: 0.5 },
    );
    io.observe(video);
    return () => io.disconnect();
  }, []);

  return (
    <figure className="w-[132px] shrink-0 snap-start sm:w-[150px]">
      <video
        ref={ref}
        src={`${BASE}/${name}.mp4`}
        poster={`${BASE}/${name}.jpg`}
        muted
        loop
        playsInline
        preload="none"
        aria-label={caption}
        className="aspect-[9/16] w-full rounded-lg border border-border bg-stage object-cover"
      />
      <figcaption className="mt-1.5 text-[12px] leading-snug text-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}

/**
 * «Примеры подложек» рядом с загрузкой во вкладке «На вашем видео» (и сразу после онбординга —
 * это тот же экран загрузки): какое видео нужно. Лента прокручивается вбок.
 */
export function BackingExamples({ className = "" }: { className?: string }) {
  const t = useT();
  return (
    <section aria-label={t.upload.examplesTitle} className={`max-w-[820px] ${className}`}>
      <h2 className="text-[17px] font-semibold">{t.upload.examplesTitle}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.upload.examplesHint}</p>
      <div className="-mx-6 mt-3 flex snap-x scroll-px-6 gap-3 overflow-x-auto px-6 pb-2 sm:mx-0 sm:scroll-px-0 sm:px-0">
        {BACKING_EXAMPLES.map((name, i) => (
          <ExampleVideo key={name} name={name} caption={t.upload.examples[i] ?? ""} />
        ))}
      </div>
    </section>
  );
}
