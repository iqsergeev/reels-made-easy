import { useEffect, useRef, useState } from "react";
import {
  DESKTOP_SCENE,
  FLOW,
  FRAME_INTERVAL_MS,
  LOOP_DURATION_SEC,
  MOBILE_MAX_WIDTH_PX,
  MOBILE_SCENE,
  TOTAL_REELS,
  readyCount,
  type AssemblyCopy,
} from "@/lib/assembly-demo";
import { useContent } from "@/lib/landing-content";
import { drawAssemblyScene } from "@/components/landing/assembly-scene";

const BACKING_MODULES = import.meta.glob("@/assets/assembly/back-*.jpg", {
  eager: true,
  import: "default",
}) as Record<string, string>;

const BACKING_URLS = Object.entries(BACKING_MODULES)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([, url]) => url);

export type AssemblyCanvasEl = HTMLCanvasElement & {
  __assemblySeek?: (time: number) => void;
  __assemblyPlay?: () => void;
  __assemblyGetTime?: () => number;
};

function copyFromContent(c: ReturnType<typeof useContent>): AssemblyCopy {
  return {
    brand: c.brand,
    hooksTitle: c.assemblyHooksTitle,
    hooksSub: c.assemblyHooksSub,
    backsTitle: c.assemblyBacksTitle,
    backsSub: c.assemblyBacksSub,
    readyTitle: c.assemblyReadyTitle,
    machineIdle: c.assemblyMachineIdle,
    machineWork: c.assemblyMachineWork,
    machineDone: c.assemblyMachineDone,
    captionIdle: c.assemblyCaptionIdle,
    captionWork: c.assemblyCaptionWork,
    captionDone: c.assemblyCaptionDone,
    subline: c.assemblySubline,
    gridHint: c.assemblyGridHint,
    gridDone: c.assemblyGridDone,
    tagline: c.assemblyTagline,
    hookOne: c.assemblyHookOne,
    hookFew: c.assemblyHookFew,
    hookMany: c.assemblyHookMany,
    backOne: c.assemblyBackOne,
    backFew: c.assemblyBackFew,
    backMany: c.assemblyBackMany,
    reelsWord: c.assemblyReelsWord,
    readyCaption: [c.demoCount[0] ?? "", c.demoCount[1] ?? ""],
    demoNote: c.demoNote,
    finishLine: c.assemblyFinish,
  };
}

function isMobileWidth(): boolean {
  return typeof window !== "undefined" && window.matchMedia(`(max-width:${MOBILE_MAX_WIDTH_PX}px)`).matches;
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function reducedStillTime(): number {
  // Спокойный кадр середины сборки, без движения.
  return FLOW.outputStart + FLOW.outputDuration + 130 * FLOW.outputStep;
}

export function AssemblyDemo() {
  const c = useContent();
  const canvasRef = useRef<AssemblyCanvasEl>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(0);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduced = prefersReducedMotion();
    let mobileNow = isMobileWidth();
    setMobile(mobileNow);
    let images: (HTMLImageElement | null)[] = [];
    const hooks = c.hooks.slice(0, 30);
    const copy = copyFromContent(c);

    let time = reduced ? reducedStillTime() : 0;
    let playing = !reduced;
    let wantedPlaying = !reduced;
    let visible = true;
    let lastFrame = 0;
    let anchorTime = 0;
    let anchorClock = performance.now() / 1000;
    let raf = 0;
    let framesReady = false;

    const captureTime = () => {
      if (playing) time = (anchorTime + Math.max(0, performance.now() / 1000 - anchorClock)) % LOOP_DURATION_SEC;
    };
    const syncClock = () => {
      anchorTime = time;
      anchorClock = performance.now() / 1000;
    };
    const setPlaying = (next: boolean) => {
      captureTime();
      playing = next && visible && !document.hidden && !reduced;
      syncClock();
    };

    const size = () => {
      const scene = mobileNow ? MOBILE_SCENE : DESKTOP_SCENE;
      const css = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round((css.width || scene.width) * dpr));
      const h = Math.max(1, Math.round((css.height || scene.height) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const paint = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      size();
      const scene = mobileNow ? MOBILE_SCENE : DESKTOP_SCENE;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = canvas.width / dpr;
      const cssH = canvas.height / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#f5f5f5";
      ctx.fillRect(0, 0, cssW, cssH);
      const scale = Math.min(cssW / scene.width, cssH / scene.height);
      const ox = (cssW - scene.width * scale) / 2;
      const oy = (cssH - scene.height * scale) / 2;
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
      drawAssemblyScene(ctx, time, { hooks, images, copy }, mobileNow);
      const total = Math.min(TOTAL_REELS, hooks.length * Math.max(1, images.length || 30));
      const count = readyCount(time, total);
      canvas.dataset['assemblyTime'] = time.toFixed(3);
      canvas.dataset['assemblyReady'] = String(count);
      canvas.dataset['assemblyLayout'] = mobileNow ? "mobile" : "desktop";
      setReady((prev) => (prev === count ? prev : count));
    };

    const tick = (now: number) => {
      if (now - lastFrame >= FRAME_INTERVAL_MS) {
        lastFrame = now;
        if (playing) time = (anchorTime + Math.max(0, now / 1000 - anchorClock)) % LOOP_DURATION_SEC;
        paint();
      }
      raf = requestAnimationFrame(tick);
    };

    canvas.__assemblySeek = (next: number) => {
      time = ((next % LOOP_DURATION_SEC) + LOOP_DURATION_SEC) % LOOP_DURATION_SEC;
      playing = false;
      wantedPlaying = false;
      syncClock();
      paint();
    };
    canvas.__assemblyPlay = () => {
      wantedPlaying = true;
      setPlaying(true);
    };
    canvas.__assemblyGetTime = () => time;

    const loadImages = () => {
      Promise.all(
        BACKING_URLS.map(
          (src) =>
            new Promise<HTMLImageElement | null>((resolve) => {
              const img = new Image();
              img.onload = () => resolve(img);
              img.onerror = () => resolve(null);
              img.src = src;
            }),
        ),
      ).then((loaded) => {
        images = loaded.filter(Boolean);
        framesReady = true;
        paint();
      });
    };

    const onResize = () => {
      const next = isMobileWidth();
      if (next !== mobileNow) {
        mobileNow = next;
        setMobile(next);
      }
      paint();
    };

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        setPlaying(wantedPlaying);
      },
      { threshold: 0 },
    );
    io.observe(canvas);

    const onVisibility = () => setPlaying(wantedPlaying);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("resize", onResize);
    loadImages();
    if (reduced) {
      time = reducedStillTime();
      paint();
    }
    syncClock();
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
      delete canvas.__assemblySeek;
      delete canvas.__assemblyPlay;
      delete canvas.__assemblyGetTime;
    };
  }, [c]);

  const scene = mobile ? MOBILE_SCENE : DESKTOP_SCENE;

  return (
    <div
      ref={wrapperRef}
      data-assembly-demo="1"
      className="assembly-demo flex min-h-0 w-full max-w-full flex-1 flex-col overflow-hidden"
    >
      <div className="assembly-demo-stage min-h-0 w-full max-w-full flex-1 overflow-hidden">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={c.assemblyAria}
          className="block h-full w-full max-w-full"
          width={scene.width}
          height={scene.height}
        />
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-3 px-3 py-2">
        <strong className="font-display min-w-14 text-center text-3xl font-bold tabular-nums text-foreground sm:text-4xl">
          {ready}
        </strong>
        <span className="text-left text-xs leading-snug text-muted-foreground sm:text-sm">
          {c.demoCount[0]}
          <br />
          {c.demoCount[1]}
        </span>
      </div>
      <p className="shrink-0 px-3 pb-2 text-center text-[10px] text-muted-foreground sm:text-xs">{c.demoNote}</p>
    </div>
  );
}
