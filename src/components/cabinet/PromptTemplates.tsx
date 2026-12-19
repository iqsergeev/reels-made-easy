import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Building2, Check, ChevronDown, Copy, Clapperboard, Image as ImageIcon, LayoutTemplate, Megaphone, Mic, Move3d, Play, Quote, Sun, User, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PromptTemplate } from "@/lib/prompt-templates";

const ICONS = { film: Clapperboard, box: Box, quote: Quote, move: Move3d, sun: Sun, mic: Mic, image: ImageIcon, user: User, layout: LayoutTemplate, megaphone: Megaphone, city: Building2 } as const;
const TONES = {
  dark: "bg-gradient-to-br from-neutral-800 to-neutral-950 text-white",
  mid: "bg-gradient-to-br from-neutral-400 to-neutral-600 text-white",
  light: "bg-gradient-to-br from-neutral-100 to-neutral-300 text-neutral-900",
} as const;

const DIMENSIONS: Record<string, string> = {
  "9:16": "1080×1920",
  "16:9": "1920×1080",
  "1:1": "1080×1080",
  "4:5": "1080×1350",
  "3:4": "1080×1440",
  "4:3": "1440×1080",
  "2:3": "1080×1620",
  "3:2": "1620×1080",
};

/** Формат с размерами в пикселях, например «9:16 (1080×1920)». */
export function formatDimensions(aspect: string): string {
  const d = DIMENSIONS[aspect];
  return d ? aspect + " (" + d + ")" : aspect;
}

function TemplateModal({
  t,
  lang,
  sec,
  testId,
  onClose,
  onUse,
}: {
  t: PromptTemplate;
  lang: "ru" | "en";
  sec?: ((n: number) => string) | undefined;
  testId: string;
  onClose: () => void;
  onUse: (t: PromptTemplate) => void;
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

  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(t.prompt[lang]);
    } catch {
      // clipboard may be unavailable
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const vertical = /^(9:16|4:5|3:4|2:3)$/.test(t.aspect);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
      data-testid={testId + "-modal-backdrop"}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.title[lang]}
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[92dvh] w-full min-w-0 max-w-[880px] flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-neutral-950 text-white shadow-2xl sm:flex-row sm:rounded-3xl"
        data-testid={testId + "-modal"}
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={en ? "Close" : "Закрыть"}
          className="absolute right-3 top-3 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
          data-testid={testId + "-modal-close"}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
        <div
          className={cn(
            "flex min-w-0 shrink-0 items-center justify-center bg-black sm:w-[46%]",
            vertical ? "h-[42dvh] sm:h-auto" : "h-[32dvh] sm:h-auto",
          )}
        >
          {t.videoUrl ? (
            <video
              src={t.videoUrl}
              poster={t.posterUrl}
              autoPlay
              muted
              loop
              playsInline
              controls
              className="h-full max-h-full w-full object-contain"
              data-testid={testId + "-modal-video"}
            />
          ) : t.imageUrl ? (
            <img src={t.imageUrl} alt={t.title[lang]} className="h-full max-h-full w-full object-contain" data-testid={testId + "-modal-image"} />
          ) : null}
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4 sm:p-6">
          <h3 className="pr-10 text-[17px] font-semibold leading-tight">{t.title[lang]}</h3>
          <div className="flex flex-wrap gap-1.5 text-[12px]" data-testid={testId + "-modal-format"}>
            <span className="rounded-full bg-white/10 px-2.5 py-1">
              {(en ? "Format: " : "Формат: ") + formatDimensions(t.aspect)}
            </span>
            {t.duration ? (
              <span className="rounded-full bg-white/10 px-2.5 py-1">
                {(en ? "Duration: " : "Длительность: ") + (sec ? sec(t.duration) : (en ? t.duration + " s" : t.duration + " с"))}
              </span>
            ) : null}
          </div>
          <div className="min-w-0">
            <div className="mb-1 text-[12px] font-medium text-white/60">{en ? "Prompt" : "Промпт"}</div>
            <p
              className="whitespace-pre-wrap break-words rounded-2xl bg-white/5 p-3 text-[13px] leading-relaxed text-white/90"
              data-testid={testId + "-modal-prompt"}
            >
              {t.prompt[lang]}
            </p>
          </div>
          <div className="mt-auto flex flex-col gap-2 pt-1 sm:flex-row">
            <button
              type="button"
              onClick={copy}
              className="flex h-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/20 px-4 text-[13px] font-medium hover:bg-white/10"
              data-testid={testId + "-modal-copy"}
            >
              {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              {copied ? (en ? "Copied" : "Скопировано") : en ? "Copy prompt" : "Скопировать промпт"}
            </button>
            <button
              type="button"
              onClick={() => onUse(t)}
              className="flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white sm:flex-1 px-5 text-[14px] font-semibold text-neutral-950 hover:bg-white/90"
              data-testid={testId + "-modal-use"}
            >
              {en ? "Use template" : "Использовать шаблон"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

let activePromptPreviewStop: (() => void) | null = null;

function MediaTemplateCard({
  t,
  lang,
  onOpen,
  sec,
  testId,
  priority = false,
}: {
  t: PromptTemplate;
  lang: "ru" | "en";
  onOpen: (t: PromptTemplate) => void;
  sec?: ((n: number) => string) | undefined;
  testId: string;
  priority?: boolean;
}) {
  const [active, setActive] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const cardRef = useRef<HTMLButtonElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const isVideo = Boolean(t.videoUrl);
  const poster = t.posterUrl ?? t.imageUrl;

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
        // ignore if metadata is not loaded yet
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
          if (activePromptPreviewStop === stopRef.current) activePromptPreviewStop = null;
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [isVideo, active]);

  useEffect(() => {
    return () => {
      if (activePromptPreviewStop === stopRef.current) activePromptPreviewStop = null;
    };
  }, []);

  const activate = () => {
    if (isVideo) {
      if (activePromptPreviewStop && activePromptPreviewStop !== stopRef.current) {
        activePromptPreviewStop();
      }
      activePromptPreviewStop = stopRef.current;
    }
    setActive(true);
    const v = videoRef.current;
    if (v) {
      const p = v.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    }
  };

  const deactivate = () => {
    stopPlayback();
    if (activePromptPreviewStop === stopRef.current) activePromptPreviewStop = null;
  };

  return (
    <button
      ref={cardRef}
      type="button"
      onClick={() => onOpen(t)}
      onMouseEnter={activate}
      onMouseLeave={deactivate}
      onFocus={activate}
      onBlur={deactivate}
      aria-haspopup="dialog"
      className="group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card text-left transition-all duration-200 hover:border-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
      data-testid={testId + "-card"}
      data-template={t.id}
      data-active={active ? "true" : "false"}
    >
      <span className="relative block aspect-[9/16] w-full overflow-hidden bg-muted">
        {poster && !posterLoaded ? (
          <span
            aria-hidden="true"
            data-testid={testId + "-skeleton"}
            className="pointer-events-none absolute inset-0 animate-pulse bg-muted"
          />
        ) : null}
        {poster ? (
          <img
            ref={imgRef}
            src={poster}
            alt={t.title[lang]}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={priority ? "high" : undefined}
            onLoad={() => setPosterLoaded(true)}
            onError={() => setPosterLoaded(true)}
            className={cn(
              "h-full w-full object-cover transition-[opacity,transform] duration-300 group-hover:scale-[1.03]",
              posterLoaded ? "opacity-100" : "opacity-0",
            )}
            data-testid={testId + "-poster"}
          />
        ) : null}
        {isVideo ? (
          <video
            ref={videoRef}
            src={t.videoUrl}
            poster={t.posterUrl}
            muted
            loop
            playsInline
            preload="none"
            onLoadedData={() => setVideoReady(true)}
            onCanPlay={() => setVideoReady(true)}
            aria-hidden="true"
            className={cn(
              "absolute inset-0 h-full w-full object-cover transition-opacity duration-200",
              active && videoReady ? "opacity-100" : "opacity-0",
            )}
            data-testid={testId + "-video"}
          />
        ) : null}

        <span className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1">
          <span className="flex items-center gap-1">
            <span className="rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
              {t.aspect}
            </span>
            {t.duration && sec ? (
              <span className="rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                {sec(t.duration)}
              </span>
            ) : null}
          </span>
          {isVideo ? (
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-opacity duration-200",
                active ? "opacity-0" : "opacity-100",
              )}
              aria-hidden="true"
            >
              <Play className="ml-0.5 size-3 fill-current" />
            </span>
          ) : null}
        </span>

        {/* Только однострочное название на лёгком градиенте - видео остаётся видно целиком */}
        <span
          className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-2.5 pb-2 pt-6"
          data-testid={testId + "-title"}
        >
          <span className="block truncate text-[12px] font-semibold text-white drop-shadow">{t.title[lang]}</span>
        </span>
      </span>
    </button>
  );
}

function ImageTemplateCard({
  t,
  lang,
  onPick,
  testId,
}: {
  t: PromptTemplate;
  lang: "ru" | "en";
  onPick: (t: PromptTemplate) => void;
  testId: string;
}) {
  const [active, setActive] = useState(false);
  const en = lang === "en";

  return (
    <button
      type="button"
      onClick={() => onPick(t)}
      onMouseEnter={() => setActive(true)}
      onMouseLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      className="group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-neutral-950 text-left transition-all duration-200 hover:border-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
      data-testid={testId + "-card"}
      data-template={t.id}
      data-active={active ? "true" : "false"}
    >
      <span className="relative block aspect-[4/5] w-full overflow-hidden bg-neutral-950">
        <img
          src={t.imageUrl}
          alt={t.title[lang]}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          data-testid={testId + "-image"}
        />

        {/* Верхняя строка: формат кадра */}
        <span className="pointer-events-none absolute inset-x-2 top-2 flex items-center justify-between gap-1">
          <span className="rounded-full bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
            {t.aspect}
          </span>
        </span>

        {/* Нижняя подпись по умолчанию (скрывается при всплытии промпта) */}
        <span
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 pb-2.5 pt-8 transition-opacity duration-200",
            active ? "opacity-0" : "opacity-100",
          )}
        >
          <span className="block truncate text-[13px] font-semibold text-white">{t.title[lang]}</span>
          <span className="mt-0.5 hidden text-[11px] text-white/75 sm:line-clamp-1">{t.lead[lang]}</span>
          <span className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-white/75 sm:hidden">
            {t.prompt[lang]}
          </span>
        </span>

        {/* Всплывающий оверлей с промптом при наведении или фокусе */}
        <span
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-0 flex flex-col bg-gradient-to-t from-black/95 via-black/90 to-black/70 px-2.5 pb-2.5 pt-6 backdrop-blur-[2px] transition-all duration-200",
            active ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
          )}
          data-testid={testId + "-prompt-overlay"}
          data-active={active ? "true" : "false"}
        >
          <span className="truncate text-[12px] font-semibold text-white">{t.title[lang]}</span>
          <span className="mt-1 line-clamp-5 text-[11px] leading-snug text-white/90">
            {t.prompt[lang]}
          </span>
          <span className="mt-2 inline-flex w-fit items-center rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-white">
            {en ? "Click to use" : "Нажми, чтобы подставить"}
          </span>
        </span>
      </span>
    </button>
  );
}

/** Галерея шаблонов промптов (1.524): визуальные карточки с превью и всплывающим промптом для видео и картинок. */
export function PromptTemplates({
  templates,
  lang,
  defaultOpen,
  onPick,
  sec,
  testId,
}: {
  templates: readonly PromptTemplate[];
  lang: "ru" | "en";
  defaultOpen: boolean;
  onPick: (t: PromptTemplate) => void;
  sec?: (n: number) => string;
  testId: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [preview, setPreview] = useState<PromptTemplate | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  const en = lang === "en";
  return (
    <div className="mx-auto w-full min-w-0 max-w-[760px]" data-testid={testId}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-1.5 px-1 py-1.5 text-left text-[13px] font-semibold text-muted-foreground hover:text-foreground"
        data-testid={testId + "-toggle"}
      >
        <LayoutTemplate className="size-4" aria-hidden="true" />
        <span>{en ? "Templates" : "Шаблоны"}</span>
        <span className="font-normal">{en ? "- pick one and edit" : "- выбери и поправь под себя"}</span>
        <ChevronDown className={cn("ml-auto size-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open ? (
        <div className="mt-1.5 grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {templates.map((t, idx) => {
            if (t.videoUrl || t.imageUrl) {
              return <MediaTemplateCard key={t.id} t={t} lang={lang} onOpen={setPreview} sec={sec} testId={testId} priority={idx < 4} />;
            }
            if (t.imageUrl) {
              return <ImageTemplateCard key={t.id} t={t} lang={lang} onPick={onPick} testId={testId} />;
            }
            const Icon = ICONS[t.icon];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onPick(t)}
                className="group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card text-left transition-colors hover:border-foreground/40"
                data-testid={testId + "-card"}
                data-template={t.id}
              >
                <span className={cn("relative flex h-16 w-full items-center justify-center", TONES[t.tone])}>
                  <Icon className="size-6 opacity-80" aria-hidden="true" />
                  <span className="absolute bottom-1.5 left-1.5 flex gap-1">
                    <span className="rounded-full bg-background/85 px-1.5 py-0.5 text-[11px] font-medium text-foreground">{t.aspect}</span>
                    {t.duration && sec ? <span className="rounded-full bg-background/85 px-1.5 py-0.5 text-[11px] font-medium text-foreground">{sec(t.duration)}</span> : null}
                  </span>
                </span>
                <span className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
                  <span className="truncate text-[13px] font-semibold">{t.title[lang]}</span>
                  <span className="line-clamp-1 text-[12px] text-muted-foreground">{t.lead[lang]}</span>
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      {preview ? (
        <TemplateModal
          t={preview}
          lang={lang}
          sec={sec}
          testId={testId}
          onClose={closePreview}
          onUse={(t) => {
            setPreview(null);
            onPick(t);
          }}
        />
      ) : null}
    </div>
  );
}
