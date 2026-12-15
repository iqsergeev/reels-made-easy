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
import { loadBackingsWithRetry } from "@/lib/assembly-backings";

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
    let playing = false;
    let wantedPlaying = !reduced;
    let visible = false;
    let lastFrame = 0;
    let anchorTime = 0;
    let anchorClock = performance.now() / 1000;
    let raf = 0;
    let redrawId = 0;
    let disposed = false;
    let drawingPending = false;
    let drawScene: typeof import("@/components/landing/assembly-scene").drawAssemblyScene | undefined;
    // Размер холста в CSS-пикселях: обновляет ResizeObserver, а не getBoundingClientRect в каждом кадре
    // (принудительный пересчёт вёрстки во время прокрутки давал подёргивания).
    let box: { w: number; h: number } | null = null;

    const captureTime = () => {
      if (playing) time = (anchorTime + Math.max(0, performance.now() / 1000 - anchorClock)) % LOOP_DURATION_SEC;
    };
    const syncClock = () => {
      anchorTime = time;
      anchorClock = performance.now() / 1000;
    };
    const setPlaying = (next: boolean) => {
      captureTime();
      playing = next && visible && !document.hidden && !reduced && !!drawScene;
      syncClock();
    };

    const size = () => {
      const scene = mobileNow ? MOBILE_SCENE : DESKTOP_SCENE;
      if (!box) {
        const css = canvas.getBoundingClientRect();
        box = { w: css.width, h: css.height };
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round((box.w || scene.width) * dpr));
      const h = Math.max(1, Math.round((box.h || scene.height) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };

    const paint = () => {
      if (!drawScene) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      size();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cssW = canvas.width / dpr;
      const cssH = canvas.height / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#f5f5f5";
      ctx.fillRect(0, 0, cssW, cssH);
      drawScene(ctx, time, { hooks, images, copy }, mobileNow, cssW, cssH);
      const total = Math.min(TOTAL_REELS, hooks.length * Math.max(1, images.length || 30));
      const count = readyCount(time, total);
      canvas.dataset['assemblyTime'] = time.toFixed(3);
      canvas.dataset['assemblyReady'] = String(count);
      canvas.dataset['assemblyLayout'] = mobileNow ? "mobile" : "desktop";
      setReady((prev) => (prev === count ? prev : count));
    };

    // Пока человек крутит страницу, холст не перерисовывается (картинка замирает и оживает через долю секунды после остановки):
    // тяжёлая отрисовка не мешает плавной прокрутке, особенно на телефоне.
    let scrolling = false;
    let scrollTimer = 0;
    const onScroll = () => {
      scrolling = true;
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        scrolling = false;
      }, 140);
    };
    // Пока блок вне экрана, кадры не рисуются и цикл кадров остановлен: холст не отнимает время у прокрутки.
    const tick = (now: number) => {
      raf = 0;
      if (!visible) return;
      if (!playing) return;
      if (!scrolling && now - lastFrame >= FRAME_INTERVAL_MS) {
        lastFrame = now;
        if (playing) time = (anchorTime + Math.max(0, now / 1000 - anchorClock)) % LOOP_DURATION_SEC;
        paint();
      }
      raf = requestAnimationFrame(tick);
    };
    const startLoop = () => {
      if (!raf && visible && playing) raf = requestAnimationFrame(tick);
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
      startLoop();
    };
    canvas.__assemblyGetTime = () => time;

    // Не загружаем 30 подложек до показа сборки и не рисуем по кадру на каждое фото.
    // Движущаяся сцена сама подхватит новые картинки в tick, для статичной хватит одного кадра.
    let stopLoadingImages: (() => void) | undefined;
    const updateScene = () => {
      setPlaying(wantedPlaying);
      if (!visible || document.hidden) return;
      stopLoadingImages ??= loadBackingsWithRetry(BACKING_URLS, {
        onUpdate: (loaded) => {
          images = loaded;
          if (!visible || document.hidden || playing || redrawId) return;
          redrawId = requestAnimationFrame(() => {
            redrawId = 0;
            if (visible && !document.hidden && !playing) paint();
          });
        },
      });
      if (!drawScene) {
        if (drawingPending) return;
        drawingPending = true;
        // Геометрия анимации не нужна при открытии лендинга.
        void import("@/components/landing/assembly-scene").then(
          (scene) => {
            if (disposed) return;
            drawScene = scene.drawAssemblyScene;
            updateScene();
          },
          () => {
            drawingPending = false;
          },
        );
        return;
      }
      if (playing) startLoop();
      else paint();
    };

    const onResize = () => {
      const next = isMobileWidth();
      if (next !== mobileNow) {
        mobileNow = next;
        setMobile(next);
      }
      box = null;
      if (visible) paint();
    };
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => onResize());
    ro?.observe(canvas);

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        updateScene();
      },
      // Только пока блок реально виден: запас по краям заставлял тяжёлый холст рисоваться на соседних экранах
      // (первом и «Галерее»), и прокрутка к ним и от них дёргалась. Последний кадр холст хранит сам.
      { threshold: 0, rootMargin: "0px" },
    );
    io.observe(canvas);

    document.addEventListener("visibilitychange", updateScene);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(redrawId);
      io.disconnect();
      ro?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.clearTimeout(scrollTimer);
      document.removeEventListener("visibilitychange", updateScene);
      window.removeEventListener("resize", onResize);
      delete canvas.__assemblySeek;
      delete canvas.__assemblyPlay;
      delete canvas.__assemblyGetTime;
      stopLoadingImages?.();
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
      <div className="assembly-count flex shrink-0 items-center justify-center gap-3 px-3">
        <strong className="font-display min-w-12 text-center text-2xl font-bold tabular-nums text-foreground sm:text-3xl">
          {ready}
        </strong>
        <span className="text-left text-xs leading-tight text-muted-foreground sm:text-sm">
          {c.demoCount[0]}
          <br />
          {c.demoCount[1]}
        </span>
      </div>
      <p className="assembly-note shrink-0 px-3 pb-2 text-center text-xs text-muted-foreground">{c.demoNote}</p>
    </div>
  );
}
