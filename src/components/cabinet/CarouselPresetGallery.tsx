import { useEffect, useRef, useState } from "react";
import { Check, Eye, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAROUSEL_PRESETS, type CarouselPresetId, type CarouselPresetMeta } from "@/lib/carousel";

function PresetPreviewModal({
  preset,
  selected,
  onClose,
  onSelect,
  onStart,
}: {
  preset: CarouselPresetMeta;
  selected: boolean;
  onClose: () => void;
  onSelect: (preset: CarouselPresetMeta) => void;
  onStart: (preset: CarouselPresetMeta) => void;
}) {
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

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      onClick={onClose}
      data-testid="carousel-preset-modal-backdrop"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={preset.name}
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[92dvh] w-full min-w-0 max-w-[820px] flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-neutral-950 text-white shadow-2xl sm:flex-row sm:rounded-3xl"
        data-testid="carousel-preset-modal"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Закрыть"
          className="absolute right-3 top-3 z-10 flex size-9 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
          data-testid="carousel-preset-modal-close"
        >
          <X className="size-4" aria-hidden="true" />
        </button>

        <div className="flex shrink-0 items-center justify-center bg-black p-4 sm:w-[340px] sm:p-5">
          <img
            src={preset.previewSrc}
            alt={preset.name}
            className="aspect-[4/5] max-h-[46dvh] w-auto rounded-2xl object-cover shadow-lg sm:max-h-[72dvh] sm:w-full"
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-between gap-4 overflow-y-auto p-5 sm:p-6">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 pr-8">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90">
                <span
                  className="size-2.5 rounded-full border border-white/30"
                  style={{ backgroundColor: preset.swatchBg, boxShadow: "inset 0 0 0 2px " + preset.swatchAccent }}
                  aria-hidden="true"
                />
                {preset.shortTag}
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/80">
                4:5 · 1080×1350
              </span>
            </div>

            <h3 className="text-[22px] font-bold leading-tight tracking-tight">{preset.name}</h3>
            <p className="text-[14px] leading-relaxed text-white/80">{preset.description}</p>

            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">Лучше всего подходит для</p>
              <p className="mt-1 text-[13px] font-medium text-white/90">{preset.bestFor}</p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                onSelect(preset);
                onClose();
              }}
              className={cn(
                "inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold transition-colors",
                selected
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                  : "border-white/20 bg-white/5 text-white hover:bg-white/10",
              )}
              data-testid="carousel-preset-modal-select"
            >
              <Check className="size-4" aria-hidden="true" />
              {selected ? "Стиль выбран" : "Выбрать стиль"}
            </button>
            <button
              type="button"
              onClick={() => {
                onStart(preset);
                onClose();
              }}
              className="inline-flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white px-5 text-[14px] font-semibold text-neutral-950 hover:bg-white/90"
              data-testid="carousel-preset-modal-use"
            >
              <Sparkles className="size-4" aria-hidden="true" />
              Создать в этом стиле
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Визуальная галерея из 8 стилей каруселей (вертикальные карточки 4:5 + модалка предпросмотра). */
export function CarouselPresetGallery({
  selectedPreset,
  onSelectPreset,
  onStartWithPreset,
}: {
  selectedPreset: CarouselPresetId;
  onSelectPreset: (preset: CarouselPresetMeta) => void;
  onStartWithPreset: (preset: CarouselPresetMeta) => void;
}) {
  const [preview, setPreview] = useState<CarouselPresetMeta | null>(null);

  return (
    <div className="min-w-0" data-testid="carousel-preset-gallery">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold tracking-tight">Стиль карусели</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Выбери оформление - все слайды соберутся в этом стиле (1080×1350, 4:5).
          </p>
        </div>
      </div>

      <ul className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 lg:gap-3">
        {CAROUSEL_PRESETS.map((preset) => {
          const active = preset.id === selectedPreset;
          return (
            <li key={preset.id} className="min-w-0">
              <div
                className={cn(
                  "group relative flex size-full min-w-0 flex-col overflow-hidden rounded-2xl border bg-card transition-all",
                  active
                    ? "border-foreground ring-2 ring-foreground/20"
                    : "border-border hover:border-foreground/40",
                )}
                data-testid={"carousel-preset-card-" + preset.id}
              >
                <button
                  type="button"
                  onClick={() => setPreview(preset)}
                  className="relative block aspect-[4/5] w-full cursor-pointer overflow-hidden bg-muted text-left"
                  aria-label={"Открыть стиль " + preset.name}
                  data-testid={"carousel-preset-open-" + preset.id}
                >
                  <img
                    src={preset.previewSrc}
                    alt={preset.name}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                  {active && (
                    <span
                      className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-neutral-950/85 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-xs"
                      data-testid="carousel-preset-active-badge"
                    >
                      <Check className="size-3" aria-hidden="true" /> Выбран
                    </span>
                  )}

                  <span className="pointer-events-none absolute right-2 top-2 inline-flex size-7 items-center justify-center rounded-full bg-black/55 text-white opacity-90 backdrop-blur-xs transition-opacity group-hover:opacity-100">
                    <Eye className="size-3.5" aria-hidden="true" />
                  </span>
                </button>

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 p-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-bold leading-tight text-foreground">{preset.name}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{preset.shortTag}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    className={cn(
                      "flex h-8 w-full cursor-pointer items-center justify-center gap-1 rounded-xl border text-[12px] font-semibold transition-colors",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background text-foreground hover:border-foreground/40",
                    )}
                    data-testid={"carousel-preset-select-" + preset.id}
                  >
                    {active ? (
                      <>
                        <Check className="size-3.5" aria-hidden="true" /> Выбран
                      </>
                    ) : (
                      "Выбрать"
                    )}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {preview && (
        <PresetPreviewModal
          preset={preview}
          selected={preview.id === selectedPreset}
          onClose={() => setPreview(null)}
          onSelect={onSelectPreset}
          onStart={onStartWithPreset}
        />
      )}
    </div>
  );
}
