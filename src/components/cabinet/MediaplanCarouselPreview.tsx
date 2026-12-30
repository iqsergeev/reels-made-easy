import {
  lazy,
  Suspense,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type TouchEvent,
} from "react";
import { ChevronLeft, ChevronRight, Images } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { parseDoc, type CarouselDoc } from "@/lib/carousel";
import type { GeneratedItem } from "@/lib/content.functions";
import { importedSlideUrls } from "@/lib/carousel-import-view";

// Рендерер слайдов (canvas) и загрузка ИИ-фонов подгружаются только когда в плане есть карусель.
const SlideCanvas = lazy(() => import("./CarouselParts").then((m) => ({ default: m.SlideCanvas })));
const CarouselBgLoader = lazy(() =>
  import("./CarouselParts").then((m) => ({ default: m.CarouselBgLoader })),
);

const COPY = {
  ru: {
    carousel: "Карусель",
    slides: (n: number) =>
      `${n} ${n % 10 === 1 && n % 100 !== 11 ? "слайд" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "слайда" : "слайдов"}`,
    counter: (i: number, n: number) => `${i} / ${n}`,
    prev: "Предыдущий слайд",
    next: "Следующий слайд",
    open: "Открыть слайды карусели",
    hint: "Листай стрелками или свайпом",
  },
  en: {
    carousel: "Carousel",
    slides: (n: number) => `${n} ${n === 1 ? "slide" : "slides"}`,
    counter: (i: number, n: number) => `${i} / ${n}`,
    prev: "Previous slide",
    next: "Next slide",
    open: "Open carousel slides",
    hint: "Swipe or use the arrows",
  },
} as const;

type Bgs = readonly unknown[];

function Slide({
  doc,
  index,
  bg,
  scale,
}: {
  doc: CarouselDoc;
  index: number;
  bg?: unknown;
  scale: number;
}) {
  return (
    <Suspense
      fallback={<span className="block w-full bg-muted/40" style={{ aspectRatio: "4 / 5" }} />}
    >
      <SlideCanvas
        doc={doc}
        index={index}
        scale={scale}
        bg={bg as never}
        className="rounded-none"
      />
    </Suspense>
  );
}

/**
 * Превью карусели в «Медиаплане»: настоящий первый слайд (тот же рисунок, что уходит в публикацию),
 * бейдж «1 / N», стрелки и свайп прямо в миниатюре, по нажатию - просмотр всех слайдов.
 */
export function MediaplanCarouselPreview({
  item,
  locale,
  compact = false,
}: {
  item: GeneratedItem;
  locale: string;
  /** Маленькая миниатюра (сетка, лента): без стрелок, только бейдж. */
  compact?: boolean;
}) {
  const c = COPY[locale.startsWith("en") ? "en" : "ru"];
  const doc = parseDoc(item.params["carousel"]);
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState(false);
  const [bgs, setBgs] = useState<Bgs>([]);
  const touch = useRef<{ x: number; y: number } | null>(null);

  if (!doc || !doc.slides.length) {
    return (
      <Images
        className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    );
  }
  const imported = importedSlideUrls(item.params);
  const total = imported.length || doc.slides.length;
  const current = Math.min(index, total - 1);
  const step = (d: number) => setIndex((i) => (Math.min(i, total - 1) + d + total) % total);

  const stop = (e: MouseEvent | TouchEvent) => e.stopPropagation();

  function onTouchStart(e: TouchEvent) {
    e.stopPropagation();
    const p = e.touches[0];
    touch.current = p ? { x: p.clientX, y: p.clientY } : null;
  }
  function onTouchEnd(e: TouchEvent) {
    e.stopPropagation();
    const s = touch.current;
    touch.current = null;
    const p = e.changedTouches[0];
    if (!s || !p) return;
    const dx = p.clientX - s.x;
    const dy = p.clientY - s.y;
    if (Math.abs(dx) >= 30 && Math.abs(dx) > Math.abs(dy) * 1.2) step(dx < 0 ? 1 : -1);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      step(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      step(1);
    }
  }

  const arrow =
    "absolute top-1/2 z-[2] inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-black/65 text-white";

  return (
    <>
      {doc.format === "ai" ? (
        <Suspense fallback={null}>
          <CarouselBgLoader id={item.id} doc={doc} onChange={setBgs} />
        </Suspense>
      ) : null}
      <div
        className="absolute inset-0 flex cursor-pointer items-center justify-center bg-black"
        data-testid="mediaplan-carousel-preview"
        data-slide={current + 1}
        role="button"
        tabIndex={0}
        aria-label={`${c.open}: ${c.counter(current + 1, total)}`}
        onClick={(e) => {
          e.stopPropagation();
          setViewer(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            setViewer(true);
          } else onKey(e);
        }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <div className="w-full">
          {imported.length ? (
            <img
              src={imported[current]}
              alt=""
              loading="lazy"
              className="mx-auto max-h-full w-full object-contain"
              data-testid="mediaplan-imported-carousel-slide"
            />
          ) : (
            <Slide doc={doc} index={current} bg={bgs[current]} scale={compact ? 0.2 : 0.3} />
          )}
        </div>
        <span
          className="pointer-events-none absolute left-1 top-1 z-[2] inline-flex items-center gap-0.5 rounded-full border border-white/15 bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white"
          data-testid="mediaplan-carousel-badge"
        >
          <Images className="size-2.5" aria-hidden="true" />
          {c.counter(current + 1, total)}
        </span>
        {!compact && total > 1 ? (
          <>
            <span
              role="button"
              tabIndex={-1}
              aria-label={c.prev}
              data-testid="mediaplan-carousel-prev"
              className={cn(arrow, "left-0.5")}
              onClick={(e) => {
                stop(e);
                step(-1);
              }}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </span>
            <span
              role="button"
              tabIndex={-1}
              aria-label={c.next}
              data-testid="mediaplan-carousel-next"
              className={cn(arrow, "right-0.5")}
              onClick={(e) => {
                stop(e);
                step(1);
              }}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </span>
          </>
        ) : null}
      </div>
      {viewer ? (
        <CarouselSlidesViewer
          imported={imported}
          doc={doc}
          bgs={bgs}
          index={current}
          locale={locale}
          onIndex={setIndex}
          onClose={() => setViewer(false)}
        />
      ) : null}
    </>
  );
}

function CarouselSlidesViewer({
  imported = [],
  doc,
  bgs,
  index,
  locale,
  onIndex,
  onClose,
}: {
  imported?: string[];
  doc: CarouselDoc;
  bgs: Bgs;
  index: number;
  locale: string;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const c = COPY[locale.startsWith("en") ? "en" : "ru"];
  const total = imported.length || doc.slides.length;
  const touch = useRef<{ x: number; y: number } | null>(null);
  const step = (d: number) => onIndex((index + d + total) % total);
  const nav =
    "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground transition-colors hover:bg-muted disabled:opacity-40";
  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent
        className="w-[calc(100vw-1.5rem)] max-w-[420px] rounded-2xl border border-border bg-background p-4 text-foreground"
        data-testid="mediaplan-carousel-viewer"
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") step(-1);
          if (e.key === "ArrowRight") step(1);
        }}
      >
        <DialogTitle className="flex items-center gap-2 pr-8 text-[16px] font-semibold">
          <Images className="size-4" aria-hidden="true" />
          <span>{c.carousel}</span>
          <span
            className="rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[11px] font-semibold tabular-nums"
            data-testid="mediaplan-carousel-viewer-counter"
          >
            {c.counter(index + 1, total)}
          </span>
        </DialogTitle>
        <div
          className="mt-3 overflow-hidden rounded-xl border border-border bg-black"
          onTouchStart={(e) => {
            const p = e.touches[0];
            touch.current = p ? { x: p.clientX, y: p.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const s = touch.current;
            touch.current = null;
            const p = e.changedTouches[0];
            if (!s || !p) return;
            const dx = p.clientX - s.x;
            if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(e.changedTouches[0]!.clientY - s.y))
              step(dx < 0 ? 1 : -1);
          }}
        >
          {imported.length ? (
            <img src={imported[index]} alt="" className="mx-auto max-h-[70dvh] w-full object-contain" data-testid="mediaplan-imported-carousel-viewer-slide" />
          ) : (
            <Slide doc={doc} index={index} bg={bgs[index]} scale={0.5} />
          )}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            className={nav}
            aria-label={c.prev}
            onClick={() => step(-1)}
            disabled={total < 2}
            data-testid="mediaplan-carousel-viewer-prev"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <div className="flex max-w-full flex-wrap justify-center gap-1" aria-hidden="true">
              {Array.from({ length: total }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "h-1.5 rounded-full transition-all",
                    i === index ? "w-4 bg-foreground" : "w-1.5 bg-muted-foreground/40",
                  )}
                />
              ))}
            </div>
            <span className="text-[11px] text-muted-foreground">
              {c.slides(total)} · {c.hint}
            </span>
          </div>
          <button
            type="button"
            className={nav}
            aria-label={c.next}
            onClick={() => step(1)}
            disabled={total < 2}
            data-testid="mediaplan-carousel-viewer-next"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
