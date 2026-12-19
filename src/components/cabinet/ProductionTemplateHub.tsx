import { Children, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUpRight, Check, Copy, Play, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSmoothPingPongAutoScroll } from "@/hooks/use-smooth-ping-pong-auto-scroll";
import { IMAGE_TEMPLATES, VIDEO_TEMPLATES, type PromptTemplate } from "@/lib/prompt-templates";
import { CAROUSEL_STYLE_TEMPLATES, type CarouselStyleTemplate } from "@/lib/carousel-style-templates";
import { formatDimensions } from "./PromptTemplates";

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
          <div key={i} className="w-[44%] shrink-0 sm:w-[30%] lg:w-[23%]">
            {child}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Визуальное HTML/CSS превью 4:5 слайда карусели (без фиолетового и жёлтого). */
export function CarouselSlidePreview({
  template,
  lang,
  compact = false,
}: {
  template: CarouselStyleTemplate;
  lang: "ru" | "en";
  compact?: boolean;
}) {
  const tag = template.sampleTag[lang];
  const heading = template.sampleHeading[lang];
  const body = template.sampleBody[lang];

  if (template.styleKey === "editorial") {
    return (
      <div className="relative flex aspect-[4/5] w-full flex-col justify-between overflow-hidden bg-[#f6f4ef] p-3.5 text-[#141414]">
        <div className="flex items-center justify-between border-b border-[#141414]/15 pb-2 text-[9px] font-semibold tracking-[0.14em] text-[#5b5b5b]">
          <span>{tag}</span>
          <span>xReels.</span>
        </div>
        <div className="my-auto py-2">
          <div
            className={cn(
              "font-bold leading-[1.12] tracking-tight text-[#141414]",
              compact ? "line-clamp-4 text-[14px]" : "line-clamp-4 text-[16px] sm:text-[17px]",
            )}
            style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
          >
            {heading}
          </div>
          <p className="mt-2 line-clamp-2 text-[10.5px] leading-snug text-[#5b5b5b]">{body}</p>
        </div>
        <div className="flex items-center justify-between border-t border-[#141414]/15 pt-2 text-[9.5px] font-semibold text-[#e4572e]">
          <span>{lang === "en" ? "Swipe →" : "Листай →"}</span>
          <span className="size-1.5 rounded-full bg-[#e4572e]" />
        </div>
      </div>
    );
  }

  if (template.styleKey === "swiss") {
    return (
      <div className="relative flex aspect-[4/5] w-full flex-col justify-between overflow-hidden bg-[#ebe7de] p-3.5 text-[#141414]">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-block bg-[#e4572e] px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white">
            {tag}
          </span>
          <span className="text-[11px] font-black text-[#141414]/40">01</span>
        </div>
        <div className="my-auto border-l-[3px] border-[#e4572e] pl-2.5">
          <div
            className={cn(
              "font-extrabold leading-[1.1] tracking-tight text-[#141414]",
              compact ? "line-clamp-4 text-[13.5px]" : "line-clamp-4 text-[15.5px]",
            )}
          >
            {heading}
          </div>
          <p className="mt-1.5 line-clamp-2 text-[10px] leading-snug text-[#4b4b4b]">{body}</p>
        </div>
        <div className="grid grid-cols-4 gap-1 pt-1">
          <span className="h-1 rounded-full bg-[#141414]" />
          <span className="h-1 rounded-full bg-[#141414]/20" />
          <span className="h-1 rounded-full bg-[#141414]/20" />
          <span className="h-1 rounded-full bg-[#141414]/20" />
        </div>
      </div>
    );
  }

  if (template.styleKey === "minimal") {
    return (
      <div className="relative flex aspect-[4/5] w-full flex-col justify-between overflow-hidden bg-white p-4 text-[#141414]">
        <span className="inline-flex w-fit rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[9px] font-semibold tracking-wide text-neutral-600">
          {tag}
        </span>
        <div className="my-auto">
          <div
            className={cn(
              "font-bold leading-[1.15] tracking-tight text-neutral-900",
              compact ? "line-clamp-4 text-[13.5px]" : "line-clamp-4 text-[15.5px]",
            )}
          >
            {heading}
          </div>
          <p className="mt-2 line-clamp-2 text-[10.5px] leading-snug text-neutral-500">{body}</p>
        </div>
        <div className="flex items-center gap-1.5 text-[9.5px] font-medium text-neutral-400">
          <span className="inline-flex size-4 items-center justify-center rounded-full bg-neutral-900 text-[8px] font-bold text-white">1</span>
          <span>{lang === "en" ? "Save this list" : "Сохрани себе"}</span>
        </div>
      </div>
    );
  }

  if (template.styleKey === "noir") {
    return (
      <div className="relative flex aspect-[4/5] w-full flex-col justify-between overflow-hidden bg-gradient-to-b from-[#0f1115] to-[#1a1d24] p-3.5 text-white">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-[#34d399]/15 px-2 py-0.5 text-[9px] font-semibold tracking-wide text-[#34d399]">
            {tag}
          </span>
          <span className="size-2 rounded-full bg-[#34d399]" />
        </div>
        <div className="my-auto">
          <div
            className={cn(
              "font-extrabold leading-[1.12] tracking-tight text-white",
              compact ? "line-clamp-4 text-[13.5px]" : "line-clamp-4 text-[15.5px]",
            )}
          >
            {heading}
          </div>
          <p className="mt-2 line-clamp-2 text-[10.5px] leading-snug text-[#a7adb8]">{body}</p>
        </div>
        <div className="flex items-center justify-between border-t border-white/10 pt-2 text-[9.5px] font-semibold text-[#34d399]">
          <span>{lang === "en" ? "Read next →" : "Смотреть разбор →"}</span>
          <span className="text-white/40">01/07</span>
        </div>
      </div>
    );
  }

  if (template.styleKey === "ocean") {
    return (
      <div className="relative flex aspect-[4/5] w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0b2540] via-[#123a63] to-[#0f2e24] p-3.5 text-white">
        <span className="pointer-events-none absolute -right-8 -top-8 size-28 rounded-full bg-[#38bdf8]/20 blur-2xl" />
        <span className="relative inline-flex w-fit rounded-full border border-[#38bdf8]/35 bg-[#38bdf8]/15 px-2 py-0.5 text-[9px] font-semibold tracking-wide text-[#7dd3fc]">
          {tag}
        </span>
        <div className="relative my-auto">
          <div
            className={cn(
              "font-extrabold leading-[1.12] tracking-tight text-white",
              compact ? "line-clamp-4 text-[13.5px]" : "line-clamp-4 text-[15.5px]",
            )}
          >
            {heading}
          </div>
          <p className="mt-2 line-clamp-2 text-[10.5px] leading-snug text-[#b6c8dc]">{body}</p>
        </div>
        <div className="relative flex items-center justify-between text-[9.5px] font-semibold text-[#38bdf8]">
          <span>{lang === "en" ? "Slide 1 of 7" : "Слайд 1 из 7"}</span>
          <span>→</span>
        </div>
      </div>
    );
  }

  // poster
  return (
    <div className="relative flex aspect-[4/5] w-full flex-col justify-between overflow-hidden bg-gradient-to-b from-[#1f2328] to-[#111317] p-3.5 text-white">
      <div className="flex items-center justify-between">
        <span className="rounded bg-[#f87171] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#1f2328]">
          {tag}
        </span>
        <span className="text-[10px] font-bold text-white/40">4:5</span>
      </div>
      <div className="my-auto">
        <div
          className={cn(
            "font-black uppercase leading-[1.06] tracking-tight text-white",
            compact ? "line-clamp-4 text-[14.5px]" : "line-clamp-4 text-[16.5px]",
          )}
          style={{ fontFamily: '"Arial Narrow", "Roboto Condensed", Arial, sans-serif' }}
        >
          {heading}
        </div>
        <p className="mt-2 line-clamp-2 text-[10.5px] leading-snug text-[#b3b8c0]">{body}</p>
      </div>
      <div className="h-1 w-12 rounded-full bg-[#f87171]" />
    </div>
  );
}

let activeHubPreviewStop: (() => void) | null = null;

function HubMediaTemplateCard({
  kind,
  template,
  lang,
  onPreview,
  onUse,
  testIdPrefix,
  priority = false,
}: {
  kind: "neural" | "images";
  template: PromptTemplate;
  lang: "ru" | "en";
  onPreview: (pick: ProductionTemplatePick) => void;
  onUse: (pick: ProductionTemplatePick) => void;
  testIdPrefix: string;
  priority?: boolean;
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
      className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-200 hover:border-foreground/40"
      data-testid={testIdPrefix + "-card"}
      data-template={template.id}
      data-active={active ? "true" : "false"}
      onMouseEnter={activate}
      onMouseLeave={deactivate}
    >
      <button
        type="button"
        onClick={() => onPreview(pick)}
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
            fetchPriority={priority ? "high" : undefined}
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
            src={template.videoUrl}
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
          <span className="rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            {template.aspect}
          </span>
          {template.duration ? (
            <span className="rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
              {en ? template.duration + "s" : template.duration + " с"}
            </span>
          ) : null}
        </span>
        {isVideo && !active ? (
          <span className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm">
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
          onClick={() => onUse(pick)}
          className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-2.5 text-[12px] font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid={testIdPrefix + "-want-same"}
        >
          <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{en ? "I want this" : "Хочу такое же"}</span>
        </button>
      </div>
    </div>
  );
}

function HubCarouselTemplateCard({
  template,
  lang,
  onPreview,
  onUse,
  testIdPrefix,
  compact = false,
}: {
  template: CarouselStyleTemplate;
  lang: "ru" | "en";
  onPreview: (pick: ProductionTemplatePick) => void;
  onUse: (pick: ProductionTemplatePick) => void;
  testIdPrefix: string;
  compact?: boolean;
}) {
  const en = lang === "en";
  const pick: ProductionTemplatePick = { kind: "carousels", template };
  return (
    <div
      className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-200 hover:border-foreground/40"
      data-testid={testIdPrefix + "-card"}
      data-template={template.id}
    >
      <button
        type="button"
        onClick={() => onPreview(pick)}
        aria-haspopup="dialog"
        aria-label={template.title[lang]}
        className="relative block w-full cursor-pointer overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid={testIdPrefix + "-preview"}
      >
        <CarouselSlidePreview template={template} lang={lang} compact={compact} />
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
          onClick={() => onUse(pick)}
          className="mt-auto flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-foreground px-2.5 text-[12px] font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid={testIdPrefix + "-want-same"}
        >
          <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{en ? "I want this" : "Хочу такое же"}</span>
        </button>
      </div>
    </div>
  );
}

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

        <div className="flex h-[40dvh] min-w-0 shrink-0 items-center justify-center bg-black p-4 sm:h-auto sm:w-[46%]">
          {target.kind === "carousels" ? (
            <div className="w-full max-w-[260px] overflow-hidden rounded-2xl shadow-xl">
              <CarouselSlidePreview template={target.template} lang={lang} />
            </div>
          ) : target.template.videoUrl ? (
            <video
              src={target.template.videoUrl}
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
            : CAROUSEL_STYLE_TEMPLATES.slice(0, 4).map((tpl) => (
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
}: {
  lang: "ru" | "en";
  onOpenStudio: (kind: HubTemplateKind) => void;
  onUseTemplate: (pick: ProductionTemplatePick) => void;
}) {
  const [modal, setModal] = useState<ModalTarget>(null);
  const en = lang === "en";

  return (
    <div className="mt-7 flex min-w-0 flex-col gap-8 lg:mt-9 lg:gap-10" data-testid="production-hub-galleries">
      {/* 1. Шаблоны: Видео с нейросетями */}
      <section id="hub-gallery-neural" className="min-w-0 scroll-mt-4" data-testid="hub-gallery-neural">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
              {en ? "Templates: AI video" : "Шаблоны: Видео с нейросетями"}
            </h3>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
              {en
                ? "Hover to play, click «I want this» to start right away"
                : "Наведи на карточку, чтобы увидеть движение - нажми «Хочу такое же», и запрос сразу уйдёт в работу"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenStudio("neural")}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-foreground/40"
            data-testid="hub-gallery-create-neural"
          >
            <span>{en ? "Create from scratch" : "Создать с нуля"}</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <TemplateSlider testId="hub-slider-neural">
          {VIDEO_TEMPLATES.map((tpl, idx) => (
            <HubMediaTemplateCard
              key={tpl.id}
              kind="neural"
              template={tpl}
              lang={lang}
              onPreview={setModal}
              onUse={onUseTemplate}
              testIdPrefix={"hub-gallery-neural-" + tpl.id}
              priority={idx < 4}
            />
          ))}
        </TemplateSlider>
      </section>

      {/* 2. Шаблоны: Карусели */}
      <section id="hub-gallery-carousels" className="min-w-0 scroll-mt-4" data-testid="hub-gallery-carousels">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
              {en ? "Templates: Carousels" : "Шаблоны: Карусели"}
            </h3>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
              {en
                ? "Ready visual styles 4:5 - click «I want this» to start in this style"
                : "Готовые визуальные стили 4:5 - нажми «Хочу такое же», и карусель сразу начнёт собираться в этом стиле"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenStudio("carousels")}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-foreground/40"
            data-testid="hub-gallery-create-carousels"
          >
            <span>{en ? "Create from scratch" : "Создать с нуля"}</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <TemplateSlider testId="hub-slider-carousels">
          {CAROUSEL_STYLE_TEMPLATES.map((tpl) => (
            <HubCarouselTemplateCard
              key={tpl.id}
              template={tpl}
              lang={lang}
              onPreview={setModal}
              onUse={onUseTemplate}
              testIdPrefix={"hub-gallery-carousels-" + tpl.id}
            />
          ))}
        </TemplateSlider>
      </section>

      {/* 3. Шаблоны: Картинки */}
      <section id="hub-gallery-images" className="min-w-0 scroll-mt-4" data-testid="hub-gallery-images">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
              {en ? "Templates: Images" : "Шаблоны: Картинки"}
            </h3>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
              {en
                ? "Pick a style - the request starts right away"
                : "Выбери визуальный стиль - запрос сразу уйдёт в работу"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenStudio("images")}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-foreground/40"
            data-testid="hub-gallery-create-images"
          >
            <span>{en ? "Create from scratch" : "Создать с нуля"}</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <TemplateSlider testId="hub-slider-images">
          {IMAGE_TEMPLATES.map((tpl, idx) => (
            <HubMediaTemplateCard
              key={tpl.id}
              kind="images"
              template={tpl}
              lang={lang}
              onPreview={setModal}
              onUse={onUseTemplate}
              testIdPrefix={"hub-gallery-images-" + tpl.id}
              priority={idx < 4}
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
