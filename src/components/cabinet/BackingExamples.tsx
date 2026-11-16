import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/cabinet-i18n";

/** Примеры подложек: свои ролики Александра, лежат в public/examples/podlozhka (H.264 540×960, без звука). */
export const BACKING_EXAMPLES = ["ex1", "ex2", "ex3", "ex4", "ex5"] as const;
const BASE = "/examples/podlozhka";

export function examplePosterSrc(name: string): string {
  return `${BASE}/${name}.jpg`;
}

export function exampleVideoSrc(name: string): string {
  return `${BASE}/${name}.mp4`;
}

/**
 * Сразу при монтировании блока начинаем качать все 5 роликов и постеров,
 * даже те, что ещё за краем ленты: иначе браузер откладывает off-screen video
 * с preload="auto", и при прокрутке ролик вспыхивает пустым кадром.
 */
export function preloadBackingExampleAssets(): () => void {
  const links: HTMLLinkElement[] = [];
  const addLink = (href: string, as: "video" | "image", type?: string) => {
    if (document.head.querySelector(`link[rel="preload"][href="${href}"]`)) return;
    const link = document.createElement("link");
    link.rel = "preload";
    link.href = href;
    link.setAttribute("as", as);
    if (type) link.type = type;
    document.head.appendChild(link);
    links.push(link);
  };

  const ac = new AbortController();
  for (const name of BACKING_EXAMPLES) {
    const poster = examplePosterSrc(name);
    const video = exampleVideoSrc(name);
    addLink(poster, "image");
    addLink(video, "video", "video/mp4");
    if (typeof fetch === "function") {
      void fetch(poster, { signal: ac.signal, cache: "force-cache" }).catch(() => undefined);
      void fetch(video, { signal: ac.signal, cache: "force-cache" }).catch(() => undefined);
    }
  }

  return () => {
    ac.abort();
    for (const link of links) link.remove();
  };
}

/** Ролик играет, только пока виден: экономим батарею на телефоне. Загрузка от видимости не зависит. */
function ExampleVideo({ name, caption }: { name: string; caption: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;

    const markReady = () => setReady(true);
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) markReady();
    else {
      video.addEventListener("loadeddata", markReady, { once: true });
      video.addEventListener("canplay", markReady, { once: true });
    }

    let io: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(
        ([entry]) => {
          if (!entry) return;
          if (entry.isIntersecting) void video.play().catch(() => undefined);
          else video.pause();
        },
        { threshold: 0.5 },
      );
      io.observe(video);
    }

    return () => {
      video.removeEventListener("loadeddata", markReady);
      video.removeEventListener("canplay", markReady);
      io?.disconnect();
    };
  }, []);

  return (
    <figure className="w-[132px] shrink-0 snap-start sm:w-[150px]">
      <div className="relative aspect-[9/16] w-full overflow-hidden rounded-lg border border-border bg-stage">
        <img
          src={examplePosterSrc(name)}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <video
          ref={ref}
          src={exampleVideoSrc(name)}
          muted
          loop
          playsInline
          preload="auto"
          aria-label={caption}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
            ready ? "opacity-100" : "opacity-0"
          }`}
        />
      </div>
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
  useEffect(() => preloadBackingExampleAssets(), []);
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
