import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { CAROUSEL_PRESETS, type CarouselPresetId, type CarouselPresetMeta } from "@/lib/carousel";

export function CarouselPhotoGallery({
  selectedPreset,
  onSelectPreset,
  onStartWithPreset,
}: {
  selectedPreset: CarouselPresetId;
  onSelectPreset: (preset: CarouselPresetMeta) => void;
  onStartWithPreset: (preset: CarouselPresetMeta) => void;
}) {
  const active = CAROUSEL_PRESETS.find((p) => p.id === selectedPreset) ?? CAROUSEL_PRESETS[0]!;

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="carousel-photo-gallery">
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[18px] font-bold tracking-tight sm:text-[20px]">Выбери фото-стиль карусели</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            Реальные отрендеренные слайды с фото 4:5 - подставим твою тему и соберём карусель за минуту.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onStartWithPreset(active)}
          className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-foreground px-4 text-[13px] font-semibold text-background transition-opacity hover:opacity-90"
          data-testid="carousel-photo-start-btn"
        >
          Создать в стиле «{active.name}»
        </button>
      </div>

      <ul className="grid min-w-0 grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-4">
        {CAROUSEL_PRESETS.map((preset) => {
          const isSelected = preset.id === active.id;
          return (
            <li key={preset.id} className="min-w-0">
              <div
                className={cn(
                  "flex h-full min-w-0 flex-col gap-2 rounded-2xl border bg-card p-2 transition-colors sm:p-2.5",
                  isSelected ? "border-2 border-foreground" : "border-border hover:border-foreground/40",
                )}
                data-testid={"carousel-photo-card-" + preset.id}
              >
                <button
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className="group relative block aspect-[4/5] w-full cursor-pointer overflow-hidden rounded-xl bg-muted text-left"
                  aria-pressed={isSelected}
                  aria-label={"Выбрать стиль «" + preset.name + "»"}
                >
                  <img
                    src={preset.previewSrc}
                    alt={preset.name}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  {isSelected && (
                    <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-foreground px-2 py-0.5 text-[11px] font-semibold text-background">
                      <Check className="size-3" aria-hidden="true" /> Выбран
                    </span>
                  )}
                </button>

                <div className="flex min-w-0 items-center justify-between gap-2 px-0.5 pt-0.5">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-bold leading-tight sm:text-[14px]">{preset.name}</div>
                    <div className="truncate text-[11px] text-muted-foreground sm:text-[12px]">{preset.shortTag}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartWithPreset(preset)}
                    className={cn(
                      "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full px-3 text-[12px] font-semibold transition-colors",
                      isSelected
                        ? "bg-foreground text-background hover:opacity-90"
                        : "bg-muted text-foreground hover:bg-foreground hover:text-background",
                    )}
                    data-testid={"carousel-photo-pick-" + preset.id}
                  >
                    {isSelected ? "Начать" : "Выбрать"}
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
