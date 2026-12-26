import { memo, useCallback, useMemo, useState } from "react";
import { Eye, Sparkles, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useTemplateRotation } from "@/lib/template-rotation";
import { contentModel } from "@/lib/content-models";
import {
  IMAGE_MOODBOARDS,
  IMAGE_STYLE_PRESETS,
  IMAGE_TEMPLATE_CATEGORIES,
  TRENDING_IMAGE_TEMPLATES,
  type ImageMoodboardPreset,
  type ImageStylePreset,
  type ImageTemplateCategory,
  type PromptTemplate,
} from "@/lib/prompt-templates";

function imageInputBadge(tpl: PromptTemplate, en: boolean): string {
  const slots = tpl.inputSlots ?? [];
  if (slots.includes("refs")) return en ? "Photo ref" : "По фото";
  return en ? "Text" : "Текст";
}

const TrendingImageCard = memo(function TrendingImageCard({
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
  const modelName = tpl.model ? contentModel(tpl.model).name : null;

  return (
    <div
      data-testid={"trending-image-card-" + tpl.id}
      data-template={tpl.id}
      data-model={tpl.model ?? ""}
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
        aria-label={tpl.title[lang]}
        className="relative aspect-[3/4] w-full cursor-pointer overflow-hidden bg-black text-left outline-none"
      >
        {tpl.imageUrl ? (
          <img
            src={tpl.imageUrl}
            alt={tpl.title[lang]}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            data-testid={"trending-image-poster-" + tpl.id}
          />
        ) : null}

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-1.5 p-2">
          <span className="rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-medium leading-none text-white">
            {imageInputBadge(tpl, en)}
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPreview(tpl);
          }}
          aria-label={en ? "Preview image" : "Смотреть превью"}
          data-testid={"trending-image-preview-" + tpl.id}
          className="absolute right-2 top-2 z-10 inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/80 text-white transition-colors hover:bg-black/85"
        >
          <Eye className="size-3.5" aria-hidden="true" />
        </button>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2.5 pb-2.5 pt-8">
          <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-white">
            {tpl.title[lang]}
          </p>
          {modelName ? (
            <p className="mt-1 truncate text-[10.5px] font-medium text-white/75">
              {modelName} - {tpl.aspect}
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
          data-testid={"trending-image-use-" + tpl.id}
          className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3 text-[12px] font-semibold text-background transition-opacity hover:opacity-90"
        >
          <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{en ? "Use template" : "Использовать"}</span>
        </button>
      </div>
    </div>
  );
});

export function TrendingImageTemplatesSection({
  lang,
  onSelectTemplate,
}: {
  lang: "ru" | "en";
  onSelectTemplate: (tpl: PromptTemplate, styleSuffix?: string) => void;
}) {
  const en = lang === "en";
  const [category, setCategory] = useState<ImageTemplateCategory | "all">("all");
  const [showPresets, setShowPresets] = useState(false);
  const [activePreset, setActivePreset] = useState<ImageStylePreset | null>(null);
  const [activeMoodboard, setActiveMoodboard] = useState<ImageMoodboardPreset | null>(null);
  const [preview, setPreview] = useState<PromptTemplate | null>(null);

  // Каждый заход в «Шаблоны» - новый порядок карточек, внутри захода порядок стабилен.
  const rotate = useTemplateRotation("my-content-image-templates");
  const rotated = rotate(TRENDING_IMAGE_TEMPLATES);
  const rotatedPresets = rotate(IMAGE_STYLE_PRESETS, undefined, "presets");
  const rotatedMoodboards = rotate(IMAGE_MOODBOARDS, undefined, "moodboards");

  const visible = useMemo(
    () => (category === "all" ? rotated : rotated.filter((t) => t.imageCategory === category)),
    [category, rotated],
  );

  const combinedStyleSuffix = useMemo(() => {
    const parts = [activePreset?.modifier[lang], activeMoodboard?.modifier[lang]].filter(Boolean);
    return parts.length ? parts.join(", ") : undefined;
  }, [activePreset, activeMoodboard, lang]);

  const handleSelect = useCallback(
    (tpl: PromptTemplate) => {
      onSelectTemplate(tpl, combinedStyleSuffix);
    },
    [onSelectTemplate, combinedStyleSuffix],
  );

  const handleApplyStyleOnly = () => {
    if (!combinedStyleSuffix) return;
    const titleParts = [activePreset?.label[lang], activeMoodboard?.label[lang]].filter(Boolean);
    const synthetic: PromptTemplate = {
      id: "style-preset-" + (activePreset?.id ?? activeMoodboard?.id ?? "custom"),
      icon: "image",
      tone: "mid",
      aspect: "3:4",
      model: "nano-banana-2",
      inputSlots: ["refs"],
      inputHint: {
        ru: "Загрузи фото героя или опиши сцену - стиль уже добавлен в промпт",
        en: "Upload a hero photo or describe your scene - the style is already in the prompt",
      },
      title: {
        ru: titleParts.join(" + ") || "Стилевой пресет",
        en: titleParts.join(" + ") || "Style preset",
      },
      lead: {
        ru: activePreset?.desc.ru ?? "Быстрый стилевой пресет для фото",
        en: activePreset?.desc.en ?? "Quick photo style preset",
      },
      prompt: {
        ru: `Фотореалистичный кадр, ${combinedStyleSuffix}`,
        en: `Photorealistic editorial shot, ${combinedStyleSuffix}`,
      },
    };
    onSelectTemplate(synthetic);
  };

  return (
    <section
      id="trending-image-templates"
      className="mb-8 min-w-0"
      data-testid="trending-image-templates"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[17px] font-bold leading-tight text-foreground lg:text-[20px]">
              {en ? "Trending photo templates" : "Трендовые фотошаблоны"}
            </h3>
            <span className="rounded-full bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground">
              {TRENDING_IMAGE_TEMPLATES.length}
            </span>
          </div>
          <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
            {en
              ? "Pick a photo template or combine it with style presets and moodboards - model and prompt fill in automatically."
              : "Выбери фотошаблон или добавь к нему стилевой пресет - модель, формат и промпт подставятся сами."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPresets((v) => !v)}
          data-testid="trending-image-presets-toggle"
          className={cn(
            "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors",
            showPresets || combinedStyleSuffix
              ? "bg-foreground text-background"
              : "bg-[var(--pill)] text-foreground hover:bg-muted",
          )}
        >
          <SlidersHorizontal className="size-3.5" aria-hidden="true" />
          <span>
            {en ? "Style presets" : "Стилевые пресеты"} ({IMAGE_STYLE_PRESETS.length + IMAGE_MOODBOARDS.length})
          </span>
        </button>
      </div>

      {showPresets ? (
        <div
          className="mt-3 rounded-2xl border border-border bg-card p-3"
          data-testid="trending-image-presets-panel"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] font-semibold text-foreground">
              {en ? "13 style presets" : "13 стилевых пресетов"}
            </p>
            {combinedStyleSuffix ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleApplyStyleOnly}
                  data-testid="trending-image-apply-style"
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-foreground px-3 text-[11.5px] font-semibold text-background hover:opacity-90"
                >
                  <Sparkles className="size-3" aria-hidden="true" />
                  <span>{en ? "Apply style" : "Применить стиль"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePreset(null);
                    setActiveMoodboard(null);
                  }}
                  className="inline-flex h-7 cursor-pointer items-center rounded-full bg-[var(--pill)] px-2.5 text-[11.5px] font-medium text-foreground hover:bg-muted"
                >
                  {en ? "Clear" : "Сбросить"}
                </button>
              </div>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {rotatedPresets.map((preset) => {
              const selected = activePreset?.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.desc[lang]}
                  onClick={() => setActivePreset(selected ? null : preset)}
                  data-testid={"image-style-preset-" + preset.id}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center rounded-full px-2.5 text-[11.5px] font-medium transition-colors",
                    selected
                      ? "bg-foreground text-background"
                      : "bg-[var(--pill)] text-foreground hover:bg-muted",
                  )}
                >
                  {preset.label[lang]}
                </button>
              );
            })}
          </div>

          <p className="mt-3 text-[12px] font-semibold text-foreground">
            {en ? "7 lighting moodboards" : "7 световых мудбордов"}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {rotatedMoodboards.map((mb) => {
              const selected = activeMoodboard?.id === mb.id;
              return (
                <button
                  key={mb.id}
                  type="button"
                  onClick={() => setActiveMoodboard(selected ? null : mb)}
                  data-testid={"image-moodboard-" + mb.id}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center rounded-full px-2.5 text-[11.5px] font-medium transition-colors",
                    selected
                      ? "bg-foreground text-background"
                      : "bg-[var(--pill)] text-foreground hover:bg-muted",
                  )}
                >
                  {mb.label[lang]}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label={en ? "Photo template categories" : "Категории фотошаблонов"}
        className="mt-3 flex flex-wrap gap-1.5"
        data-testid="trending-image-categories"
      >
        <button
          type="button"
          role="tab"
          aria-selected={category === "all"}
          onClick={() => setCategory("all")}
          data-testid="trending-image-cat-all"
          className={cn(
            "inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-[12px] font-medium transition-colors",
            category === "all"
              ? "bg-foreground text-background"
              : "bg-[var(--pill)] text-foreground hover:bg-muted",
          )}
        >
          {en ? "All" : "Все"} ({TRENDING_IMAGE_TEMPLATES.length})
        </button>
        {IMAGE_TEMPLATE_CATEGORIES.map((cat) => {
          const count = TRENDING_IMAGE_TEMPLATES.filter((t) => t.imageCategory === cat.id).length;
          const selected = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setCategory(cat.id)}
              data-testid={"trending-image-cat-" + cat.id}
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
        className="mt-4 grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
        data-testid="trending-image-grid"
      >
        {visible.map((tpl) => (
          <TrendingImageCard
            key={tpl.id}
            tpl={tpl}
            lang={lang}
            onSelect={handleSelect}
            onPreview={setPreview}
          />
        ))}
      </div>

      {preview ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={preview.title[lang]}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setPreview(null)}
          data-testid="trending-image-preview-modal"
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-[440px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreview(null)}
              aria-label={en ? "Close" : "Закрыть"}
              className="absolute right-3 top-3 z-10 inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90"
            >
              <X className="size-4" />
            </button>
            <div className="relative flex max-h-[58vh] w-full items-center justify-center overflow-hidden bg-black">
              {preview.imageUrl ? (
                <img
                  src={preview.imageUrl}
                  alt={preview.title[lang]}
                  className="max-h-[58vh] w-full object-contain"
                />
              ) : null}
            </div>
            <div className="flex flex-col gap-2.5 p-4">
              <div className="min-w-0">
                <h4 className="text-[15px] font-bold leading-snug text-foreground">
                  {preview.title[lang]}
                </h4>
                <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">
                  {preview.lead[lang]}
                </p>
                {preview.inputHint ? (
                  <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                    {preview.inputHint[lang]}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  const chosen = preview;
                  setPreview(null);
                  handleSelect(chosen);
                }}
                className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-[13px] font-semibold text-background hover:opacity-90"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                <span>{en ? "Use this template" : "Использовать шаблон"}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
