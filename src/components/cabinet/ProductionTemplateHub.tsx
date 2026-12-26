import { Children, memo, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUpRight, Check, ChevronLeft, ChevronRight, Copy, Lock, Play, Sparkles, X } from "lucide-react";
import { resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";
import { useTemplateRotation } from "@/lib/template-rotation";
import { useSmoothPingPongAutoScroll } from "@/hooks/use-smooth-ping-pong-auto-scroll";
import { IMAGE_TEMPLATES, VIDEO_TEMPLATES, type PromptTemplate } from "@/lib/prompt-templates";
import { CAROUSEL_STYLE_TEMPLATES, type CarouselStyleTemplate } from "@/lib/carousel-style-templates";
import { formatDimensions } from "./PromptTemplates";
import { CommunityTemplatesSection } from "./CommunityTemplatesSection";

export type HubTemplateKind = "neural" | "images" | "carousels";

export type ProductionTemplatePick =
  | { kind: "neural"; template: PromptTemplate }
  | { kind: "images"; template: PromptTemplate }
  | { kind: "carousels"; template: CarouselStyleTemplate };

type ModalTarget = ProductionTemplatePick | null;

function TemplateSlider({ children, testId }: { children: ReactNode; testId: string }) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const speed = 22 + (testId.length % 4) * 2;
  useSmoothPingPongAutoScroll(scrollerRef, { speed });
  const scrollBy = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(220, Math.floor(el.clientWidth * 0.8)), behavior: "smooth" });
  };
  const arrow = "absolute top-1/2 z-10 hidden size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-border bg-background/95 text-[20px] font-semibold leading-none text-foreground shadow-md hover:border-foreground/40 lg:inline-flex";
  const items = Children.toArray(children);
  return (
    <div className="relative mt-3 min-w-0" data-testid={testId}>
      <button type="button" aria-label="Назад" onClick={() => scrollBy(-1)} className={arrow + " left-0"} data-testid={testId + "-prev"}>‹</button>
      <button type="button" aria-label="Вперёд" onClick={() => scrollBy(1)} className={arrow + " right-0"} data-testid={testId + "-next"}>›</button>
      <div
        ref={scrollerRef}
        className="flex min-w-0 gap-2.5 [scroll-behavior:auto] overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] lg:gap-3 lg:px-11 [&::-webkit-scrollbar]:hidden"
        data-testid={testId + "-scroller"}
      >
        {items.map((child, i) => (
          <div key={i} className="w-[44%] shrink-0 [contain:layout_style_paint] sm:w-[30%] lg:w-[23%]">
            {child}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Живое превью 4:5 нового фото-стиля карусели из генератора. */
const CarouselSlidePreviewInner = function CarouselSlidePreview({
  template,
  lang,
}: {
  template: CarouselStyleTemplate;
  lang: "ru" | "en";
  compact?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true);
  }, [template.previewSrc]);
  return (
    <div className="relative aspect-[4/5] w-full overflow-hidden bg-muted">
      {!loaded ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 animate-pulse bg-muted" />
      ) : null}
      <img
        ref={imgRef}
        src={template.previewSrc}
        alt={template.title[lang]}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={cn(
          "absolute inset-0 size-full object-cover transition-opacity duration-200",
          loaded ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
};
export const CarouselSlidePreview = memo(CarouselSlidePreviewInner);

/** Интерактивный просмотр всех слайдов шаблона карусели: свайп, стрелки, клавиши и точки. */
function CarouselTemplateSlideViewer({
  template,
  lang,
}: {
  template: CarouselStyleTemplate;
  lang: "ru" | "en";
}) {
  const en = lang === "en";
  const slides = template.previewSlides.length > 0 ? template.previewSlides : [template.previewSrc];
  const total = slides.length;
  const [slideIndex, setSlideIndex] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const pointerStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setSlideIndex(0);
  }, [template.id]);

  const safeIndex = Math.min(slideIndex, Math.max(0, total - 1));
  const currentSrc = slides[safeIndex] ?? template.previewSrc;

  useEffect(() => {
    if (total <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setSlideIndex((i) => Math.min(total - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSlideIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total]);

  // Предзагрузка соседних слайдов, чтобы перелистывание было мгновенным.
  useEffect(() => {
    if (typeof Image === "undefined") return;
    for (const nextIdx of [safeIndex - 1, safeIndex + 1]) {
      const src = slides[nextIdx];
      if (!src) continue;
      const pre = new Image();
      pre.src = src;
    }
  }, [safeIndex, slides]);

  const goPrev = () => setSlideIndex((i) => Math.max(0, i - 1));
  const goNext = () => setSlideIndex((i) => Math.min(total - 1, i + 1));

  const applySwipe = (dx: number, dy: number) => {
    if (Math.abs(dx) < 36 || Math.abs(dx) <= Math.abs(dy)) return;
    if (dx < 0) goNext();
    else goPrev();
  };

  return (
    <div
      className="flex w-full max-w-[290px] flex-col items-center gap-2.5 select-none sm:max-w-[300px]"
      data-testid="hub-template-carousel-viewer"
    >
      <div
        className="relative w-full touch-pan-y overflow-hidden rounded-2xl bg-neutral-900 shadow-xl"
        data-testid="hub-template-carousel-stage"
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStart.current = t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          applySwipe(t.clientX - start.x, t.clientY - start.y);
        }}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") return;
          pointerStart.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== "mouse") return;
          const start = pointerStart.current;
          pointerStart.current = null;
          if (!start) return;
          applySwipe(e.clientX - start.x, e.clientY - start.y);
        }}
      >
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-neutral-900">
          <img
            src={currentSrc}
            alt={`${template.title[lang]} - ${en ? "Slide" : "Слайд"} ${safeIndex + 1} ${en ? "of" : "из"} ${total}`}
            draggable={false}
            className="size-full object-cover"
            data-testid="hub-template-carousel-img"
          />
        </div>

        {total > 1 ? (
          <>
            <button
              type="button"
              onClick={goPrev}
              disabled={safeIndex === 0}
              aria-label={en ? "Previous slide" : "Предыдущий слайд"}
              data-testid="hub-template-carousel-prev"
              className="absolute left-2 top-1/2 z-10 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/80 text-white transition-opacity hover:bg-black/90 disabled:cursor-default disabled:opacity-25"
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goNext}
              disabled={safeIndex >= total - 1}
              aria-label={en ? "Next slide" : "Следующий слайд"}
              data-testid="hub-template-carousel-next"
              className="absolute right-2 top-1/2 z-10 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/80 text-white transition-opacity hover:bg-black/90 disabled:cursor-default disabled:opacity-25"
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>

      {total > 1 ? (
        <div className="flex items-center gap-3">
          <span
            className="text-[12px] font-medium tabular-nums text-white/70"
            data-testid="hub-template-carousel-counter"
          >
            {safeIndex + 1} / {total}
          </span>
          <div className="flex items-center gap-1.5" role="tablist" aria-label={en ? "Carousel slides" : "Слайды карусели"}>
            {slides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={idx === safeIndex}
                aria-label={(en ? "Slide " : "Слайд ") + (idx + 1)}
                onClick={() => setSlideIndex(idx)}
                data-testid={"hub-template-carousel-dot-" + idx}
                className={cn(
                  "h-1.5 cursor-pointer rounded-full transition-all",
                  idx === safeIndex ? "w-5 bg-white" : "w-1.5 bg-white/30 hover:bg-white/55",
                )}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

let activeHubPreviewStop: (() => void) | null = null;

const HubMediaTemplateCard = memo(function HubMediaTemplateCard({
  kind,
  template,
  lang,
  onPreview,
  onUse,
  testIdPrefix,
  priority = false,
  locked = false,
  onLockedClick,
}: {
  kind: "neural" | "images";
  template: PromptTemplate;
  lang: "ru" | "en";
  onPreview: (pick: ProductionTemplatePick) => void;
  onUse: (pick: ProductionTemplatePick) => void;
  testIdPrefix: string;
  priority?: boolean;
  locked?: boolean;
  onLockedClick?: (() => void) | undefined;
}) {
  const [active, setActive] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const isVideo = Boolean(template.videoUrl);
  const poster = template.posterUrl ?? template.imageUrl;
  const en = lang === "en";
  const pick: ProductionTemplatePick = kind === "neural" ? { kind: "neural", template } : { kind: "images", template };

  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setPosterLoaded(true);
    }
  }, [poster]);

  const stopPlayback = () => {
    setActive(false);
    setVideoReady(false);
    const v = videoRef.current;
    if (v) {
      v.pause();
      try {
        v.currentTime = 0;
      } catch {
        // metadata not loaded yet
      }
    }
  };

  const stopRef = useRef(stopPlayback);
  stopRef.current = stopPlayback;

  useEffect(() => {
    if (!isVideo || !active) return;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) {
          stopRef.current();
          if (activeHubPreviewStop === stopRef.current) activeHubPreviewStop = null;
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isVideo, active]);

  useEffect(() => {
    return () => {
      if (activeHubPreviewStop === stopRef.current) activeHubPreviewStop = null;
    };
  }, []);

  useEffect(() => {
    if (!isVideo || !active) return;
    const onVisibility = () => {
      if (document.hidden) stopRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [isVideo, active]);

  const activate = () => {
    if (isVideo) {
      if (activeHubPreviewStop && activeHubPreviewStop !== stopRef.current) {
        activeHubPreviewStop();
      }
      activeHubPreviewStop = stopRef.current;
    }
    setActive(true);
  };

  const deactivate = () => {
    stopPlayback();
    if (activeHubPreviewStop === stopRef.current) activeHubPreviewStop = null;
  };

  useEffect(() => {
    if (!isVideo || !active) return;
    const v = videoRef.current;
    if (!v) return;
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }, [isVideo, active]);

  return (
    <div
      ref={cardRef}
      className={cn(
        "group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-200 [contain:layout_style_paint] hover:border-foreground/40",
        locked && "opacity-70 hover:opacity-90",
      )}
      data-testid={testIdPrefix + "-card"}
      data-template={template.id}
      data-locked={locked ? "true" : "false"}
      data-active={active ? "true" : "false"}
      onMouseEnter={activate}
      onMouseLeave={deactivate}
    >
      <button
        type="button"
        onClick={() => (locked && onLockedClick ? onLockedClick() : onPreview(pick))}
        onFocus={activate}
        onBlur={deactivate}
        aria-haspopup="dialog"
        aria-label={template.title[lang]}
        className="relative block aspect-[9/16] w-full cursor-pointer overflow-hidden bg-muted text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid={testIdPrefix + "-preview"}
      >
        {poster && !posterLoaded ? (
          <span
            aria-hidden="true"
            data-testid={testIdPrefix + "-skeleton"}
            className="pointer-events-none absolute inset-0 animate-pulse bg-muted"
          />
        ) : null}
        {poster ? (
          <img
            ref={imgRef}
            src={poster}
            alt={template.title[lang]}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={priority ? "high" : "low"}
            onLoad={() => setPosterLoaded(true)}
            onError={() => setPosterLoaded(true)}
            className={cn(
              "absolute inset-0 size-full object-cover transition-[opacity,transform] duration-300 group-hover:scale-[1.03]",
              posterLoaded ? "opacity-100" : "opacity-0",
            )}
          />
        ) : null}
        {isVideo && active ? (
          <video
            ref={videoRef}
            src={resolveBrowserVideoUrl(template.videoUrl)}
            poster={poster}
            muted
            loop
            playsInline
            autoPlay
            preload="auto"
            onLoadedData={() => setVideoReady(true)}
            onCanPlay={() => setVideoReady(true)}
            data-testid={testIdPrefix + "-video"}
            className={cn(
              "absolute inset-0 size-full object-cover transition-opacity duration-200",
              videoReady ? "opacity-100" : "opacity-0",
            )}
          />
        ) : null}
        <span className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
        <span className="absolute left-2 top-2 flex flex-wrap gap-1">
          <span className="rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white">
            {template.aspect}
          </span>
          {template.duration ? (
            <span className="rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white">
              {en ? template.duration + "s" : template.duration + " с"}
            </span>
          ) : null}
        </span>
        {locked ? (
          <span
            className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-black/85 text-white"
            data-testid={testIdPrefix + "-lock"}
            aria-hidden="true"
          >
            <Lock className="size-3.5" />
          </span>
        ) : isVideo && !active ? (
          <span className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-black/80 text-white">
            <Play className="size-3.5 fill-current" aria-hidden="true" />
          </span>
        ) : null}
        <span className="absolute inset-x-2.5 bottom-2.5 block min-w-0">
          <span className="block truncate text-[13px] font-semibold leading-tight text-white drop-shadow">
            {template.title[lang]}
          </span>
          <span className="mt-0.5 block truncate text-[11px] leading-snug text-white/75">
            {template.lead[lang]}
          </span>
        </span>
      </button>
      <div className="p-2">
        <button
          type="button"
          onClick={() => (locked && onLockedClick ? onLockedClick() : onUse(pick))}
          className={cn(
            "flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 text-[12px] font-semibold transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            locked
              ? "bg-[var(--pill)] text-foreground hover:bg-accent"
              : "bg-foreground text-background hover:opacity-90",
          )}
          data-testid={testIdPrefix + "-want-same"}
        >
          {locked ? (
            <>
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{en ? "Full access" : "Полный доступ"}</span>
            </>
          ) : (
            <>
              <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{en ? "I want this" : "Хочу такое же"}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
});

const HubCarouselTemplateCard = memo(function HubCarouselTemplateCard({
  template,
  lang,
  onPreview,
  onUse,
  testIdPrefix,
  compact = false,
  locked = false,
  onLockedClick,
}: {
  template: CarouselStyleTemplate;
  lang: "ru" | "en";
  onPreview: (pick: ProductionTemplatePick) => void;
  onUse: (pick: ProductionTemplatePick) => void;
  testIdPrefix: string;
  compact?: boolean;
  locked?: boolean;
  onLockedClick?: (() => void) | undefined;
}) {
  const en = lang === "en";
  const pick: ProductionTemplatePick = { kind: "carousels", template };
  return (
    <div
      className={cn(
        "group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-200 [contain:layout_style_paint] hover:border-foreground/40",
        locked && "opacity-70 hover:opacity-90",
      )}
      data-testid={testIdPrefix + "-card"}
      data-template={template.id}
      data-locked={locked ? "true" : "false"}
      data-preset={template.preset}
    >
      <button
        type="button"
        onClick={() => (locked && onLockedClick ? onLockedClick() : onPreview(pick))}
        aria-haspopup={locked ? undefined : "dialog"}
        aria-label={template.title[lang]}
        className="relative block w-full cursor-pointer overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid={testIdPrefix + "-preview"}
      >
        <CarouselSlidePreview template={template} lang={lang} compact={compact} />
        {locked ? (
          <span
            className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-black/85 text-white"
            data-testid={testIdPrefix + "-lock"}
            aria-hidden="true"
          >
            <Lock className="size-3.5" />
          </span>
        ) : null}
      </button>
      <div className="flex flex-1 flex-col gap-2 p-2.5">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-[13px] font-semibold leading-tight text-foreground">
              {template.title[lang]}
            </span>
            <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {template.slidesCount} {en ? "sl." : "сл."}
            </span>
          </div>
          <p className="mt-0.5 line-clamp-1 text-[11px] leading-snug text-muted-foreground">
            {template.lead[lang]}
          </p>
        </div>
        <button
          type="button"
          onClick={() => (locked && onLockedClick ? onLockedClick() : onUse(pick))}
          className={cn(
            "mt-auto flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 text-[12px] font-semibold transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            locked
              ? "bg-[var(--pill)] text-foreground hover:bg-accent"
              : "bg-foreground text-background hover:opacity-90",
          )}
          data-testid={testIdPrefix + "-want-same"}
        >
          {locked ? (
            <>
              <Lock className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{en ? "Full access" : "Полный доступ"}</span>
            </>
          ) : (
            <>
              <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{en ? "I want this" : "Хочу такое же"}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
});

function HubTemplateModal({
  target,
  lang,
  onClose,
  onUse,
}: {
  target: ProductionTemplatePick;
  lang: "ru" | "en";
  onClose: () => void;
  onUse: (pick: ProductionTemplatePick) => void;
}) {
  const en = lang === "en";
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const title = target.template.title[lang];
  const prompt = target.template.prompt[lang];
  const aspect = target.template.aspect;

  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(prompt);
    } catch {
      // clipboard unavailable
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
      data-testid="hub-template-modal-backdrop"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[92dvh] w-full min-w-0 max-w-[880px] flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-neutral-950 text-white shadow-2xl sm:flex-row sm:rounded-3xl"
        data-testid="hub-template-modal"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={en ? "Close" : "Закрыть"}
          className="absolute right-3 top-3 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
          data-testid="hub-template-modal-close"
        >
          <X className="size-4" aria-hidden="true" />
        </button>

        <div
          className={cn(
            "flex min-w-0 shrink-0 items-center justify-center bg-black p-4 sm:h-auto sm:w-[46%]",
            target.kind === "carousels" ? "h-auto max-h-[54dvh] py-4 sm:max-h-none" : "h-[40dvh]",
          )}
        >
          {target.kind === "carousels" ? (
            <CarouselTemplateSlideViewer template={target.template} lang={lang} />
          ) : target.template.videoUrl ? (
            <video
              src={resolveBrowserVideoUrl(target.template.videoUrl)}
              poster={target.template.posterUrl}
              autoPlay
              muted
              loop
              playsInline
              controls
              className="h-full max-h-full w-full object-contain"
            />
          ) : (
            <img
              src={target.template.imageUrl}
              alt={title}
              className="h-full max-h-full w-full object-contain"
            />
          )}
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4 sm:p-6">
          <h3 className="pr-10 text-[18px] font-semibold leading-tight">{title}</h3>
          <div className="flex flex-wrap gap-1.5 text-[12px]">
            <span className="rounded-full bg-white/10 px-2.5 py-1">
              {(en ? "Format: " : "Формат: ") + formatDimensions(aspect)}
            </span>
            {target.kind === "neural" && target.template.duration ? (
              <span className="rounded-full bg-white/10 px-2.5 py-1">
                {(en ? "Duration: " : "Длительность: ") + (en ? target.template.duration + " s" : target.template.duration + " с")}
              </span>
            ) : null}
            {target.kind === "carousels" ? (
              <span className="rounded-full bg-white/10 px-2.5 py-1">
                {en ? target.template.slidesCount + " slides" : target.template.slidesCount + " слайдов"}
              </span>
            ) : null}
          </div>
          <div className="min-w-0">
            <div className="mb-1 text-[12px] font-medium text-white/60">
              {target.kind === "carousels" ? (en ? "Starting topic" : "Стартовая тема") : en ? "Prompt" : "Промпт"}
            </div>
            <p
              className="whitespace-pre-wrap break-words rounded-2xl bg-white/5 p-3 text-[13px] leading-relaxed text-white/90"
              data-testid="hub-template-modal-prompt"
            >
              {prompt}
            </p>
          </div>
          <div className="mt-auto flex flex-col gap-2 pt-1 sm:flex-row">
            <button
              type="button"
              onClick={copy}
              className="flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/20 px-4 text-[13px] font-medium hover:bg-white/10"
              data-testid="hub-template-modal-copy"
            >
              {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              {copied ? (en ? "Copied" : "Скопировано") : en ? "Copy prompt" : "Скопировать промпт"}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onUse(target);
              }}
              className="flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-5 text-[14px] font-semibold text-neutral-950 hover:bg-white/90 sm:flex-1"
              data-testid="hub-template-modal-want-same"
            >
              <Sparkles className="size-4" aria-hidden="true" />
              {en ? "I want this" : "Хочу такое же"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Раскрывающаяся панель быстрого предпросмотра под средним рядом карточек. */
export function ProductionHubExpandedDrawer({
  activeKind,
  lang,
  onOpenStudio,
  onUseTemplate,
}: {
  activeKind: HubTemplateKind;
  lang: "ru" | "en";
  onOpenStudio: (kind: HubTemplateKind) => void;
  onUseTemplate: (pick: ProductionTemplatePick) => void;
}) {
  const [modal, setModal] = useState<ModalTarget>(null);
  const en = lang === "en";

  const meta: Record<HubTemplateKind, { title: string; subtitle: string; anchorId: string }> = {
    neural: {
      title: en ? "AI video templates" : "Шаблоны: Видео с нейросетями",
      subtitle: en
        ? "Pick a ready visual scene - the request starts right away"
        : "Выбери готовую сцену - запрос сразу уйдёт в работу",
      anchorId: "hub-gallery-neural",
    },
    images: {
      title: en ? "Image templates" : "Шаблоны: Картинки",
      subtitle: en
        ? "Pick a visual style - the request starts right away"
        : "Выбери стиль кадра - запрос сразу уйдёт в работу",
      anchorId: "hub-gallery-images",
    },
    carousels: {
      title: en ? "Carousel templates" : "Шаблоны: Карусели",
      subtitle: en
        ? "Pick a visual layout - the carousel starts right away"
        : "Выбери стиль слайдов - карусель сразу начнёт собираться",
      anchorId: "hub-gallery-carousels",
    },
  };

  const info = meta[activeKind];

  const scrollToFull = () => {
    const el = document.getElementById(info.anchorId);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div
      className="mt-3 min-w-0 rounded-[24px] border border-border bg-card/70 p-3.5 sm:p-4"
      data-testid={"production-hub-drawer-" + activeKind}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold leading-tight text-foreground sm:text-[16px]">
            {info.title}
          </h3>
          <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
            {info.subtitle}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={scrollToFull}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 text-[12px] font-semibold text-foreground transition-colors hover:border-foreground/40"
            data-testid={"production-hub-drawer-all-" + activeKind}
          >
            <span>{en ? "All templates" : "Все шаблоны"}</span>
            <ArrowDown className="size-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onOpenStudio(activeKind)}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-3.5 text-[12px] font-semibold text-background transition-opacity hover:opacity-90"
            data-testid={"production-hub-open-studio-" + activeKind}
          >
            <span>{en ? "Open studio" : "Открыть студию"}</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <TemplateSlider testId="hub-slider-drawer">
        {activeKind === "neural"
          ? VIDEO_TEMPLATES.slice(0, 4).map((tpl, idx) => (
              <HubMediaTemplateCard
                key={tpl.id}
                kind="neural"
                template={tpl}
                lang={lang}
                onPreview={setModal}
                onUse={onUseTemplate}
                testIdPrefix={"hub-drawer-neural-" + tpl.id}
                priority={idx < 4}
              />
            ))
          : activeKind === "images"
            ? IMAGE_TEMPLATES.slice(0, 4).map((tpl, idx) => (
                <HubMediaTemplateCard
                  key={tpl.id}
                  kind="images"
                  template={tpl}
                  lang={lang}
                  onPreview={setModal}
                  onUse={onUseTemplate}
                  testIdPrefix={"hub-drawer-images-" + tpl.id}
                  priority={idx < 4}
                />
              ))
            : CAROUSEL_STYLE_TEMPLATES.map((tpl) => (
                <HubCarouselTemplateCard
                  key={tpl.id}
                  template={tpl}
                  lang={lang}
                  onPreview={setModal}
                  onUse={onUseTemplate}
                  testIdPrefix={"hub-drawer-carousels-" + tpl.id}
                  compact
                />
              ))}
      </TemplateSlider>

      {modal ? (
        <HubTemplateModal target={modal} lang={lang} onClose={() => setModal(null)} onUse={onUseTemplate} />
      ) : null}
    </div>
  );
}

/** Нижний блок: три полноценные отдельные галереи шаблонов на экране «Что создаём?». */
export function ProductionHubGalleries({
  lang,
  onOpenStudio,
  onUseTemplate,
  lockedKinds,
  onLockedClick,
  admin = false,
}: {
  lang: "ru" | "en";
  onOpenStudio: (kind: HubTemplateKind) => void;
  onUseTemplate: (pick: ProductionTemplatePick) => void;
  lockedKinds?: Partial<Record<HubTemplateKind, boolean>>;
  onLockedClick?: ((kind: HubTemplateKind) => void) | undefined;
  admin?: boolean;
}) {
  const [modal, setModal] = useState<ModalTarget>(null);
  // Каждый заход в «Новый чат» / витрины - новый порядок шаблонов, внутри захода порядок стабилен.
  const rotate = useTemplateRotation("hub-galleries");
  const videoTemplates = rotate(VIDEO_TEMPLATES, undefined, "video");
  const imageTemplates = rotate(IMAGE_TEMPLATES, undefined, "images");
  const carouselTemplates = rotate(CAROUSEL_STYLE_TEMPLATES, undefined, "carousels");
  const en = lang === "en";
  const neuralLocked = Boolean(lockedKinds?.neural);
  const carouselsLocked = Boolean(lockedKinds?.carousels);
  const imagesLocked = Boolean(lockedKinds?.images);
  const lockedNeural = useCallback(() => onLockedClick?.("neural"), [onLockedClick]);
  const lockedCarousels = useCallback(() => onLockedClick?.("carousels"), [onLockedClick]);
  const lockedImages = useCallback(() => onLockedClick?.("images"), [onLockedClick]);
  const remixCommunity = useCallback(
    (template: PromptTemplate) => onUseTemplate({ kind: "neural", template }),
    [onUseTemplate],
  );

  const lockBadge = (kind: HubTemplateKind) => (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
      data-testid={"hub-gallery-lock-" + kind}
    >
      <Lock className="size-3 shrink-0" aria-hidden="true" />
      <span>{en ? "Full access" : "Полный доступ"}</span>
    </span>
  );

  return (
    <div className="mt-7 flex min-w-0 flex-col gap-8 lg:mt-9 lg:gap-10" data-testid="production-hub-galleries">
      {/* 1. Шаблоны: Видео с нейросетями */}
      <section
        id="hub-gallery-neural"
        className="min-w-0 scroll-mt-4"
        data-testid="hub-gallery-neural"
        data-locked={neuralLocked ? "true" : "false"}
      >
        <div className="hub-gallery-head flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
                {en ? "AI video" : "Видео с нейросетями"}
              </h3>
              {neuralLocked ? lockBadge("neural") : null}
            </div>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
              {en
                ? "Hover to play, click «I want this» to start right away"
                : "Наведи на карточку, чтобы увидеть движение - нажми «Хочу такое же», и запрос сразу уйдёт в работу"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => (neuralLocked && onLockedClick ? onLockedClick("neural") : onOpenStudio("neural"))}
            data-locked={neuralLocked ? "true" : "false"}
            className={cn(
              "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-foreground/40",
              neuralLocked && "opacity-75 hover:opacity-100",
            )}
            data-testid="hub-gallery-create-neural"
          >
            {neuralLocked ? <Lock className="size-3.5" aria-hidden="true" /> : null}
            <span>{en ? "Create from scratch" : "Создать с нуля"}</span>
            {!neuralLocked ? <ArrowUpRight className="size-3.5" aria-hidden="true" /> : null}
          </button>
        </div>
        <TemplateSlider testId="hub-slider-neural">
          {videoTemplates.map((tpl, idx) => (
            <HubMediaTemplateCard
              key={tpl.id}
              kind="neural"
              template={tpl}
              lang={lang}
              onPreview={setModal}
              onUse={onUseTemplate}
              testIdPrefix={"hub-gallery-neural-" + tpl.id}
              priority={idx < 4}
              locked={neuralLocked}
              onLockedClick={onLockedClick ? lockedNeural : undefined}
            />
          ))}
        </TemplateSlider>
      </section>

      {/* 1.5. Шаблоны сообщества (пользовательские видео + ремикс) */}
      <CommunityTemplatesSection
        lang={lang}
        admin={admin}
        locked={neuralLocked}
        onRemixTemplate={remixCommunity}
        onLockedClick={onLockedClick ? lockedNeural : undefined}
      />

      {/* 2. Шаблоны: Карусели */}
      <section
        id="hub-gallery-carousels"
        className="min-w-0 scroll-mt-4"
        data-testid="hub-gallery-carousels"
        data-locked={carouselsLocked ? "true" : "false"}
      >
        <div className="hub-gallery-head flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
                {en ? "Carousels" : "Карусели"}
              </h3>
              {carouselsLocked ? lockBadge("carousels") : null}
            </div>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
              {en
                ? "Ready visual styles 4:5 - click «I want this» to start in this style"
                : "Готовые визуальные стили 4:5 - нажми «Хочу такое же», и карусель сразу начнёт собираться в этом стиле"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => (carouselsLocked && onLockedClick ? onLockedClick("carousels") : onOpenStudio("carousels"))}
            data-locked={carouselsLocked ? "true" : "false"}
            className={cn(
              "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-foreground/40",
              carouselsLocked && "opacity-75 hover:opacity-100",
            )}
            data-testid="hub-gallery-create-carousels"
          >
            {carouselsLocked ? <Lock className="size-3.5" aria-hidden="true" /> : null}
            <span>{en ? "Create from scratch" : "Создать с нуля"}</span>
            {!carouselsLocked ? <ArrowUpRight className="size-3.5" aria-hidden="true" /> : null}
          </button>
        </div>
        <TemplateSlider testId="hub-slider-carousels">
          {carouselTemplates.map((tpl) => (
            <HubCarouselTemplateCard
              key={tpl.id}
              template={tpl}
              lang={lang}
              onPreview={setModal}
              onUse={onUseTemplate}
              testIdPrefix={"hub-gallery-carousels-" + tpl.id}
              locked={carouselsLocked}
              onLockedClick={onLockedClick ? lockedCarousels : undefined}
            />
          ))}
        </TemplateSlider>
      </section>

      {/* 3. Шаблоны: Картинки */}
      <section
        id="hub-gallery-images"
        className="min-w-0 scroll-mt-4"
        data-testid="hub-gallery-images"
        data-locked={imagesLocked ? "true" : "false"}
      >
        <div className="hub-gallery-head flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
                {en ? "Images" : "Картинки"}
              </h3>
              {imagesLocked ? lockBadge("images") : null}
            </div>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
              {en
                ? "Pick a style - the request starts right away"
                : "Выбери визуальный стиль - запрос сразу уйдёт в работу"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => (imagesLocked && onLockedClick ? onLockedClick("images") : onOpenStudio("images"))}
            data-locked={imagesLocked ? "true" : "false"}
            className={cn(
              "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-foreground/40",
              imagesLocked && "opacity-75 hover:opacity-100",
            )}
            data-testid="hub-gallery-create-images"
          >
            {imagesLocked ? <Lock className="size-3.5" aria-hidden="true" /> : null}
            <span>{en ? "Create from scratch" : "Создать с нуля"}</span>
            {!imagesLocked ? <ArrowUpRight className="size-3.5" aria-hidden="true" /> : null}
          </button>
        </div>
        <TemplateSlider testId="hub-slider-images">
          {imageTemplates.map((tpl, idx) => (
            <HubMediaTemplateCard
              key={tpl.id}
              kind="images"
              template={tpl}
              lang={lang}
              onPreview={setModal}
              onUse={onUseTemplate}
              testIdPrefix={"hub-gallery-images-" + tpl.id}
              priority={idx < 4}
              locked={imagesLocked}
              onLockedClick={onLockedClick ? lockedImages : undefined}
            />
          ))}
        </TemplateSlider>
      </section>

      {modal ? (
        <HubTemplateModal target={modal} lang={lang} onClose={() => setModal(null)} onUse={onUseTemplate} />
      ) : null}
    </div>
  );
}
