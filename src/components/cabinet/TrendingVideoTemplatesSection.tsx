import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Play, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { contentModel } from "@/lib/content-models";
import { useTemplateRotation } from "@/lib/template-rotation";
import {
  COMMUNITY_VIDEO_PROMPTS,
  TRENDING_VIDEO_TEMPLATES,
  VIDEO_TEMPLATE_CATEGORIES,
  type PromptTemplate,
  type VideoTemplateCategory,
} from "@/lib/prompt-templates";

const ALL_CURATED_VIDEO_TEMPLATES: readonly PromptTemplate[] = [
  ...TRENDING_VIDEO_TEMPLATES,
  ...COMMUNITY_VIDEO_PROMPTS,
];

let activeTrendingPreviewStop: (() => void) | null = null;

function inputBadgeLabel(tpl: PromptTemplate, en: boolean): string {
  const slots = tpl.inputSlots ?? [];
  if (slots.includes("lastFrame")) return en ? "2 frames" : "2 кадра";
  if (slots.includes("audioRefs")) return en ? "Photo + voice" : "Фото + голос";
  if (slots.includes("videoRefs")) return en ? "Video + photo" : "Видео + фото";
  if (slots.includes("imageRefs")) return en ? "References" : "Референсы";
  if (slots.includes("firstFrame")) return en ? "Photo" : "Фото";
  return en ? "Text" : "Текст";
}

const TrendingVideoCard = memo(function TrendingVideoCard({
  tpl,
  lang,
  onSelect,
  onPreview,
}: {
  tpl: PromptTemplate;
  lang: "ru" | "en";
  onSelect: (tpl: PromptTemplate) => void;
  onPreview: (tpl: PromptTemplate) => void;
}) {
  const en = lang === "en";
  const [active, setActive] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const modelName = tpl.model ? contentModel(tpl.model).name : null;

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
    if (!active) return;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) {
          stopRef.current();
          if (activeTrendingPreviewStop === stopRef.current) activeTrendingPreviewStop = null;
        }
      },
      { rootMargin: "160px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [active]);

  useEffect(() => {
    return () => {
      if (activeTrendingPreviewStop === stopRef.current) activeTrendingPreviewStop = null;
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const onVisibility = () => {
      if (document.hidden) stopRef.current();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [active]);

  const activate = () => {
    if (activeTrendingPreviewStop && activeTrendingPreviewStop !== stopRef.current) {
      activeTrendingPreviewStop();
    }
    activeTrendingPreviewStop = stopRef.current;
    setActive(true);
  };

  const deactivate = () => {
    stopPlayback();
    if (activeTrendingPreviewStop === stopRef.current) activeTrendingPreviewStop = null;
  };

  useEffect(() => {
    if (!active) return;
    const v = videoRef.current;
    if (!v) return;
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  }, [active]);

  return (
    <div
      ref={cardRef}
      data-testid={"trending-video-card-" + tpl.id}
      data-template={tpl.id}
      data-model={tpl.model ?? ""}
      onMouseEnter={activate}
      onMouseLeave={deactivate}
      className="group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card transition-all duration-200 [contain:layout_style_paint] hover:border-foreground/40"
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(tpl)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(tpl);
          }
        }}
        onFocus={activate}
        onBlur={deactivate}
        aria-label={tpl.title[lang]}
        className="relative aspect-[9/16] w-full cursor-pointer overflow-hidden bg-black text-left outline-none"
      >
        {tpl.posterUrl ? (
          <img
            src={tpl.posterUrl}
            alt={tpl.title[lang]}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            data-testid={"trending-video-poster-" + tpl.id}
          />
        ) : null}
        {active && tpl.videoUrl ? (
          <video
            ref={videoRef}
            src={tpl.videoUrl}
            poster={tpl.posterUrl}
            muted
            loop
            playsInline
            preload="metadata"
            onLoadedData={() => setVideoReady(true)}
            className={cn(
              "absolute inset-0 h-full w-full object-cover transition-opacity duration-200",
              videoReady ? "opacity-100" : "opacity-0",
            )}
            data-testid={"trending-video-player-" + tpl.id}
          />
        ) : null}

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-1.5 p-2">
          <span className="rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-medium leading-none text-white">
            {inputBadgeLabel(tpl, en)}
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPreview(tpl);
          }}
          aria-label={en ? "Preview video" : "Смотреть превью"}
          data-testid={"trending-video-preview-" + tpl.id}
          className="absolute right-2 top-2 z-10 inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/80 text-white transition-colors hover:bg-black/85"
        >
          <Play className="size-3.5 fill-current" aria-hidden="true" />
        </button>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2.5 pb-2.5 pt-8">
          <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-white">
            {tpl.title[lang]}
          </p>
          {modelName ? (
            <p className="mt-1 truncate text-[10.5px] font-medium text-white/75">
              {modelName}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-2.5">
        <p className="line-clamp-2 text-[11.5px] leading-snug text-muted-foreground">
          {tpl.lead[lang]}
        </p>
        <button
          type="button"
          onClick={() => onSelect(tpl)}
          data-testid={"trending-video-use-" + tpl.id}
          className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3 text-[12px] font-semibold text-background transition-opacity hover:opacity-90"
        >
          <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{en ? "Use template" : "Использовать"}</span>
        </button>
      </div>
    </div>
  );
});

export function TrendingVideoTemplatesSection({
  lang,
  onSelectTemplate,
}: {
  lang: "ru" | "en";
  onSelectTemplate: (tpl: PromptTemplate) => void;
}) {
  const en = lang === "en";
  const [category, setCategory] = useState<VideoTemplateCategory | "all">("all");
  const [preview, setPreview] = useState<PromptTemplate | null>(null);

  // Каждый заход в «Шаблоны» - новый порядок карточек, внутри захода порядок стабилен.
  const rotate = useTemplateRotation("my-content-video-templates");
  const rotated = rotate(ALL_CURATED_VIDEO_TEMPLATES);

  const visible = useMemo(
    () => (category === "all" ? rotated : rotated.filter((t) => t.category === category)),
    [category, rotated],
  );

  return (
    <section
      id="trending-video-templates"
      className="mb-8 min-w-0"
      data-testid="trending-video-templates"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
              {en ? "Trending video templates" : "Трендовые видеошаблоны"}
            </h3>
            <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              {ALL_CURATED_VIDEO_TEMPLATES.length}
            </span>
          </div>
          <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
            {en
              ? "Pick a template - model and prompt fill in automatically. Upload your photo and generate."
              : "Выбери шаблон - модель и промпт подставятся сами. Загрузи своё фото и запускай генерацию."}
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label={en ? "Template categories" : "Категории шаблонов"}
        className="mt-3 flex flex-wrap gap-1.5"
        data-testid="trending-video-categories"
      >
        <button
          type="button"
          role="tab"
          aria-selected={category === "all"}
          onClick={() => setCategory("all")}
          data-testid="trending-video-cat-all"
          className={cn(
            "inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-[12px] font-medium transition-colors",
            category === "all"
              ? "bg-foreground text-background"
              : "bg-[var(--pill)] text-foreground hover:bg-muted",
          )}
        >
          {en ? "All" : "Все"} ({ALL_CURATED_VIDEO_TEMPLATES.length})
        </button>
        {VIDEO_TEMPLATE_CATEGORIES.map((cat) => {
          const count = ALL_CURATED_VIDEO_TEMPLATES.filter((t) => t.category === cat.id).length;
          const selected = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setCategory(cat.id)}
              data-testid={"trending-video-cat-" + cat.id}
              className={cn(
                "inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-[12px] font-medium transition-colors",
                selected
                  ? "bg-foreground text-background"
                  : "bg-[var(--pill)] text-foreground hover:bg-muted",
              )}
            >
              {cat.label[lang]} ({count})
            </button>
          );
        })}
      </div>

      <div
        className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4"
        data-testid="trending-video-grid"
      >
        {visible.map((tpl) => (
          <TrendingVideoCard
            key={tpl.id}
            tpl={tpl}
            lang={lang}
            onSelect={onSelectTemplate}
            onPreview={setPreview}
          />
        ))}
      </div>

      {preview ? (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={() => setPreview(null)}
          data-testid="trending-video-modal-backdrop"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={preview.title[lang]}
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92dvh] w-full min-w-0 max-w-[780px] flex-col overflow-hidden rounded-t-3xl border border-border bg-card text-foreground shadow-2xl sm:flex-row sm:rounded-3xl"
            data-testid="trending-video-modal"
          >
            <button
              type="button"
              onClick={() => setPreview(null)}
              aria-label={en ? "Close" : "Закрыть"}
              className="absolute right-3 top-3 z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm hover:bg-black/85"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
            <div className="flex h-[44dvh] shrink-0 items-center justify-center bg-black sm:h-auto sm:w-[46%]">
              <video
                src={preview.videoUrl}
                poster={preview.posterUrl}
                autoPlay
                muted
                loop
                playsInline
                controls
                className="h-full max-h-full w-full object-contain"
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 overflow-y-auto p-5">
              <div className="min-w-0 space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                    {inputBadgeLabel(preview, en)}
                  </span>
                  {preview.model ? (
                    <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                      {contentModel(preview.model).name}
                    </span>
                  ) : null}
                </div>
                <h4 className="text-[19px] font-bold leading-tight">{preview.title[lang]}</h4>
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  {preview.lead[lang]}
                </p>
                {preview.inputHint ? (
                  <p className="rounded-xl border border-border bg-muted/50 px-3 py-2 text-[12px] leading-snug text-foreground">
                    {preview.inputHint[lang]}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  const picked = preview;
                  setPreview(null);
                  onSelectTemplate(picked);
                }}
                data-testid="trending-video-modal-use"
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-4 text-[13px] font-semibold text-background hover:opacity-90"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                <span>{en ? "Use this template" : "Использовать этот шаблон"}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
