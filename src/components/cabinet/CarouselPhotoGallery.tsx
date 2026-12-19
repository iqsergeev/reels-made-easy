import { Check, ImagePlus, X } from "lucide-react";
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


export const SLIDE_GALLERY_PHOTOS: readonly { id: string; label: string; src: string }[] = [
  { id: "portrait", label: "Портрет", src: "/templates/image/01-expert-portrait.webp" },
  { id: "lifestyle", label: "Лайфстайл", src: "/templates/image/05-lifestyle.webp" },
  { id: "macro", label: "Студия", src: "/templates/image/06-studio-macro.webp" },
  { id: "arch", label: "Архитектура", src: "/templates/image/07-modern-arch.webp" },
  { id: "fashion", label: "Редакция", src: "/templates/image/08-fashion-editorial.webp" },
  { id: "minimal", label: "Минимализм", src: "/templates/image/14-clean-minimalism.webp" },
];

/** Компактный выбор фото/фона для активного слайда: загрузить своё, выбрать из галереи или убрать. */
export function SlidePhotoPicker({
  selectedUrl,
  hasPhoto,
  onSelectUrl,
  onUploadFile,
  onClear,
}: {
  selectedUrl?: string | undefined;
  hasPhoto: boolean;
  onSelectUrl: (url: string) => void;
  onUploadFile: (file: File) => void;
  onClear: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="slide-photo-picker">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold text-muted-foreground">Фото на слайде</span>
        <div className="flex items-center gap-1.5">
          <label className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-[var(--pill)] px-2.5 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted">
            <ImagePlus className="size-3.5" aria-hidden="true" />
            Загрузить
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              data-testid="slide-photo-upload"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadFile(file);
                e.currentTarget.value = "";
              }}
            />
          </label>
          {hasPhoto && (
            <button
              type="button"
              onClick={onClear}
              data-testid="slide-photo-clear"
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
            >
              <X className="size-3" aria-hidden="true" /> Убрать
            </button>
          )}
        </div>
      </div>
      <div className="flex min-w-0 gap-1.5 overflow-x-auto pb-0.5">
        {SLIDE_GALLERY_PHOTOS.map((photo) => {
          const active = selectedUrl === photo.src;
          return (
            <button
              key={photo.id}
              type="button"
              onClick={() => onSelectUrl(photo.src)}
              title={photo.label}
              aria-label={"Фото «" + photo.label + "»"}
              aria-pressed={active}
              data-testid={"slide-photo-pick-" + photo.id}
              className={cn(
                "relative h-12 w-10 shrink-0 cursor-pointer overflow-hidden rounded-lg border bg-muted transition-all",
                active ? "border-2 border-foreground" : "border-border opacity-80 hover:opacity-100",
              )}
            >
              <img src={photo.src} alt={photo.label} loading="lazy" className="size-full object-cover" />
              {active && (
                <span className="absolute right-0.5 bottom-0.5 inline-flex size-4 items-center justify-center rounded-full bg-foreground text-background">
                  <Check className="size-2.5" aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
