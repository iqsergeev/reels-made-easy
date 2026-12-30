import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

const COPY = {
  ru: {
    title: "Готовая карусель",
    close: "Закрыть",
    prev: "Предыдущий слайд",
    next: "Следующий слайд",
    imported: "Загружена без генерации",
  },
  en: {
    title: "Ready carousel",
    close: "Close",
    prev: "Previous slide",
    next: "Next slide",
    imported: "Uploaded without generation",
  },
} as const;

/** Просмотр импортированной готовой карусели: исходные слайды по порядку, без редактора. */
export function ImportedCarouselViewer({
  urls,
  title,
  locale,
  onClose,
}: {
  urls: string[];
  title?: string;
  locale: string;
  onClose: () => void;
}) {
  const c = COPY[locale.startsWith("en") ? "en" : "ru"];
  const [i, setI] = useState(0);
  const n = urls.length;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + n) % Math.max(1, n));
      if (e.key === "ArrowRight") setI((x) => (x + 1) % Math.max(1, n));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [n, onClose]);
  if (typeof document === "undefined") return null;
  const idx = Math.min(i, Math.max(0, n - 1));
  const arrow =
    "absolute top-1/2 z-[2] inline-flex size-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/20 bg-black/65 text-white hover:bg-white/15";
  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex flex-col bg-black/90 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      data-testid="imported-carousel-viewer"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-3 px-4 py-3 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold">{title || c.title}</p>
          <p className="text-[12px] text-white/55">{c.imported}</p>
        </div>
        <button
          type="button"
          aria-label={c.close}
          onClick={onClose}
          className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/5 text-white hover:bg-white/15"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4"
        onClick={(e) => e.stopPropagation()}
      >
        {urls[idx] ? (
          <img
            src={urls[idx]}
            alt=""
            className="max-h-full max-w-full object-contain"
            data-testid="imported-carousel-viewer-slide"
          />
        ) : null}
        {n > 1 ? (
          <>
            <button
              type="button"
              aria-label={c.prev}
              className={`${arrow} left-3`}
              onClick={() => setI((idx - 1 + n) % n)}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={c.next}
              className={`${arrow} right-3`}
              onClick={() => setI((idx + 1) % n)}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
            <span
              className="absolute bottom-6 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-3 py-1 text-[12px] font-semibold text-white"
              data-testid="imported-carousel-viewer-counter"
            >
              {idx + 1} / {n}
            </span>
          </>
        ) : null}
      </div>
      {n > 1 ? (
        <div
          className="flex max-w-full gap-2 overflow-x-auto px-4 pb-4"
          onClick={(e) => e.stopPropagation()}
          data-testid="imported-carousel-viewer-thumbs"
        >
          {urls.map((u, k) => (
            <button
              key={k}
              type="button"
              onClick={() => setI(k)}
              aria-label={`${k + 1} / ${n}`}
              className={`h-16 w-[52px] shrink-0 overflow-hidden rounded-[8px] border ${k === idx ? "border-white" : "border-white/15 opacity-60"}`}
            >
              <img src={u} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

/** Слайд импортированной карусели как картинка (превью в Медиаплане и карточке). */
export function ImportedCarouselSlides({
  url,
  className,
}: {
  url: string | undefined;
  className?: string;
}) {
  if (!url) return null;
  return (
    <img
      src={url}
      alt=""
      loading="lazy"
      className={className ?? "max-h-full max-w-full object-contain"}
    />
  );
}
