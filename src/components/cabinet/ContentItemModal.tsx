import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Images,
  Layers,
  Send,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { parseDoc, type CarouselDoc } from "@/lib/carousel";
import type { GeneratedItem } from "@/lib/content.functions";
import { readYappingPreview } from "@/lib/yapping-preview-cache";
import { CarouselThumb, SlideCanvas, runExport, useCarouselBackgrounds } from "./CarouselParts";

function extractHashtags(text: string): string[] {
  const matches = text.match(/#[\p{L}\p{N}_-]+/gu);
  return matches ? Array.from(new Set(matches)) : [];
}

function fullDateLabel(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ContentItemModal({
  item,
  items,
  onClose,
  onSelect,
  onToggleHidden,
  onUseAsRef,
  onEditCarousel,
  onPublishCarousel,
  modelLabel,
  resolution,
  ago,
  statusText,
  isGenReady,
  isYappingRecording,
  downloadProps,
}: {
  item: GeneratedItem | null;
  items: readonly GeneratedItem[];
  onClose: () => void;
  onSelect: (item: GeneratedItem) => void;
  onToggleHidden: (item: GeneratedItem) => void;
  onUseAsRef: (item: GeneratedItem) => void;
  onEditCarousel: (item: GeneratedItem) => void;
  onPublishCarousel: (item: GeneratedItem) => void;
  modelLabel: (item: GeneratedItem) => string;
  resolution: (item: GeneratedItem) => string;
  ago: (iso: string) => string;
  statusText: (item: GeneratedItem) => string;
  isGenReady: (item: GeneratedItem) => boolean;
  isYappingRecording: (item: GeneratedItem) => boolean;
  downloadProps: (item: GeneratedItem) => { href: string | undefined; download: string | boolean };
}) {
  const t = useT();
  const c = t.myContent;
  const [slideIndex, setSlideIndex] = useState(0);

  const cdoc: CarouselDoc | null = item && item.kind === "carousel" ? parseDoc(item.params["carousel"]) : null;
  const bgState = useCarouselBackgrounds(cdoc && item ? item.id : null, cdoc);

  useEffect(() => {
    setSlideIndex(0);
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (items.length <= 1) return;
        const idx = items.findIndex((x) => x.id === item.id);
        if (idx < 0) return;
        e.preventDefault();
        const nextIdx = e.key === "ArrowLeft" ? (idx - 1 + items.length) % items.length : (idx + 1) % items.length;
        const next = items[nextIdx];
        if (next) onSelect(next);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, items, onClose, onSelect]);

  if (!item) return null;

  const ready = isGenReady(item);
  const yapping = isYappingRecording(item);
  const canUseAsRef = !cdoc && !yapping && ready && Boolean(item.url);
  const hashtags = !cdoc && item.prompt ? extractHashtags(item.prompt) : [];
  const resText = resolution(item);
  const durationVal = typeof item.params["duration"] === "number" ? item.params["duration"] : Number(item.params["duration"] || 0);
  const hasDuration = !cdoc && (item.kind === "video" || item.kind === "avatar") && Number.isFinite(durationVal) && durationVal > 0;
  const safeSlideIndex = cdoc ? Math.min(slideIndex, Math.max(0, cdoc.slides.length - 1)) : 0;
  const fullDate = fullDateLabel(item.createdAt, t.locale);

  const copyPrompt = async () => {
    if (!item.prompt) return;
    try {
      await navigator.clipboard.writeText(item.prompt);
      toast(c.promptCopied, {
        position: "top-right",
        className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
      });
    } catch {
      toast.error(c.error);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={cdoc ? c.typeCarousel : modelLabel(item)}
      data-testid="content-item-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-3 backdrop-blur-md sm:p-6"
    >
      <div
        data-testid="content-detail"
        className="relative flex min-h-0 w-full max-w-[1160px] flex-1 flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#141414] text-white shadow-2xl max-h-[calc(100dvh-7.5rem)] md:flex-row"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t.library.close}
          title={t.library.close}
          data-testid="content-modal-close"
          className="absolute right-3 top-3 z-20 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:bg-white/15"
        >
          <X className="size-4" aria-hidden="true" />
        </button>

        <aside
          data-testid="content-modal-info"
          className="flex w-full shrink-0 flex-col gap-3.5 overflow-y-auto border-b border-white/10 p-4 max-md:max-h-[40dvh] md:w-[252px] md:border-b-0 md:border-r md:p-5"
        >
          <div className="pr-8 md:pr-0">
            <time
              dateTime={item.createdAt}
              title={fullDate}
              data-testid="content-modal-date"
              className="block text-[12px] font-medium text-white/55"
            >
              {ago(item.createdAt)}
            </time>
          </div>

          {!cdoc && item.prompt ? (
            <div className="min-w-0">
              <p
                data-testid="content-modal-prompt"
                className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-white/90"
              >
                {item.prompt}
              </p>
              {hashtags.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {hashtags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex rounded-full bg-white/15 px-2 py-0.5 text-[11.5px] font-medium text-white/85"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : cdoc ? (
            <div className="min-w-0">
              <p className="text-[14px] font-semibold leading-snug text-white">
                {cdoc.slides[safeSlideIndex]?.title || item.prompt || c.typeCarousel}
              </p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid="content-modal-model"
              className="inline-flex h-6 items-center rounded-full bg-white/15 px-2.5 text-[12px] font-medium text-white"
            >
              {cdoc ? c.typeCarousel : modelLabel(item)}
            </span>
          </div>

          <dl data-testid="content-modal-params" className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-white/10 pt-3 text-[12px]">
            {resText ? (
              <div>
                <dt className="text-white/45">{c.quality}</dt>
                <dd className="mt-0.5 font-medium text-white">{resText}</dd>
              </div>
            ) : null}
            {item.aspect ? (
              <div>
                <dt className="text-white/45">{c.aspect}</dt>
                <dd className="mt-0.5 font-medium text-white">{item.aspect}</dd>
              </div>
            ) : null}
            {hasDuration ? (
              <div>
                <dt className="text-white/45">{c.duration}</dt>
                <dd className="mt-0.5 font-medium text-white">{c.seconds(durationVal)}</dd>
              </div>
            ) : null}
            {cdoc ? (
              <div>
                <dt className="text-white/45">{c.typeCarousel}</dt>
                <dd className="mt-0.5 font-medium text-white">{c.slidesCount(cdoc.slides.length)}</dd>
              </div>
            ) : null}
          </dl>

          <div data-testid="content-modal-actions" className="mt-auto flex flex-col gap-2 pt-2">
            {cdoc ? (
              <>
                {item.url ? (
                  <button
                    type="button"
                    data-testid="content-detail-use-ref"
                    onClick={() => {
                      onUseAsRef(item);
                      onClose();
                    }}
                    className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/15 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    <ImageIcon className="size-3.5" aria-hidden="true" />
                    {c.useAsRef}
                  </button>
                ) : null}
                <button
                  type="button"
                  data-testid="content-modal-download-slide"
                  onClick={() => void runExport("slide", cdoc, safeSlideIndex, bgState.bgs)}
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-3 text-[13px] font-semibold text-black transition-opacity hover:opacity-90"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  {c.downloadSlide}
                </button>
                <button
                  type="button"
                  data-testid="content-modal-download"
                  onClick={() =>
                    cdoc.format === "ai"
                      ? onEditCarousel(item)
                      : void runExport("archive", cdoc, 0, bgState.bgs)
                  }
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  {c.downloadArchive}
                </button>
                <button
                  type="button"
                  data-testid="content-modal-edit-slides"
                  onClick={() => onEditCarousel(item)}
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <Layers className="size-3.5" aria-hidden="true" />
                  {c.editSlides}
                </button>
                <button
                  type="button"
                  data-testid="content-detail-publish-carousel"
                  onClick={() => onPublishCarousel(item)}
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                >
                  <Send className="size-3.5" aria-hidden="true" />
                  {t.locale.startsWith("en") ? "Publish carousel" : "Опубликовать карусель"}
                </button>
                <button
                  type="button"
                  data-testid="content-modal-hide"
                  onClick={() => onToggleHidden(item)}
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 text-[13px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {item.hidden ? <Eye className="size-3.5" aria-hidden="true" /> : <EyeOff className="size-3.5" aria-hidden="true" />}
                  {item.hidden ? c.unhide : c.hide}
                </button>
              </>
            ) : (
              <>
                {canUseAsRef ? (
                  <button
                    type="button"
                    data-testid="content-detail-use-ref"
                    onClick={() => {
                      onUseAsRef(item);
                      onClose();
                    }}
                    className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/15 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    <ImageIcon className="size-3.5" aria-hidden="true" />
                    {c.useAsRef}
                  </button>
                ) : null}
                <a
                  data-testid="content-modal-download"
                  {...downloadProps(item)}
                  className={cn(
                    "inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-white px-3 text-[13px] font-semibold text-black transition-opacity hover:opacity-90",
                    !item.url && "pointer-events-none opacity-40",
                  )}
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  {c.download}
                </a>
                {item.prompt ? (
                  <button
                    type="button"
                    data-testid="content-modal-copy-prompt"
                    onClick={() => void copyPrompt()}
                    className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                  >
                    <Copy className="size-3.5" aria-hidden="true" />
                    {c.copyPrompt}
                  </button>
                ) : null}
                <button
                  type="button"
                  data-testid="content-modal-hide"
                  onClick={() => onToggleHidden(item)}
                  className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 text-[13px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {item.hidden ? <Eye className="size-3.5" aria-hidden="true" /> : <EyeOff className="size-3.5" aria-hidden="true" />}
                  {item.hidden ? c.unhide : c.hide}
                </button>
              </>
            )}
          </div>
        </aside>

        <div
          data-testid="content-modal-media"
          className="relative flex min-h-[240px] flex-1 items-center justify-center overflow-hidden bg-black/55 p-3 sm:p-5"
        >
          {cdoc ? (
            <div className="relative flex h-full w-full items-center justify-center">
              <div className="w-full max-w-[440px]">
                <SlideCanvas
                  doc={cdoc}
                  index={safeSlideIndex}
                  scale={0.6}
                  aspect={item.aspect === "1:1" ? "1:1" : "4:5"}
                  bg={bgState.bgs[safeSlideIndex]}
                  status={bgState.statuses[safeSlideIndex]}
                />
              </div>
              {cdoc.slides.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label={c.prevItem}
                    data-testid="content-modal-slide-prev"
                    onClick={() => setSlideIndex((i) => (i - 1 + cdoc.slides.length) % cdoc.slides.length)}
                    className="absolute left-2 top-1/2 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:bg-white/15"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={c.nextItem}
                    data-testid="content-modal-slide-next"
                    onClick={() => setSlideIndex((i) => (i + 1) % cdoc.slides.length)}
                    className="absolute right-2 top-1/2 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:bg-white/15"
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                  <span
                    data-testid="content-modal-carousel-counter"
                    className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-3 py-1 text-[12px] font-semibold text-white backdrop-blur-sm"
                  >
                    {safeSlideIndex + 1} / {cdoc.slides.length}
                  </span>
                </>
              ) : null}
            </div>
          ) : item.url ? (
            item.kind === "image" ? (
              <img
                key={item.id}
                src={item.url}
                alt=""
                className="max-h-full max-w-full rounded-xl object-contain"
              />
            ) : (
              <video
                key={item.id}
                src={item.url}
                poster={yapping ? (readYappingPreview(item.id)?.poster ?? item.posterUrl ?? undefined) : undefined}
                controls
                playsInline
                className="max-h-full max-w-full rounded-xl bg-black object-contain"
              />
            )
          ) : (
            <div className="flex size-full items-center justify-center p-6 text-center text-[13.5px] font-medium text-white/60">
              {statusText(item)}
            </div>
          )}
        </div>
      </div>

      {items.length > 0 ? (
        <div
          data-testid="content-modal-strip"
          className="mt-3 flex max-w-full shrink-0 items-center gap-2 overflow-x-auto px-2 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((it) => {
            const active = it.id === item.id;
            const thumbDoc = it.kind === "carousel" ? parseDoc(it.params["carousel"]) : null;
            return (
              <button
                key={it.id}
                type="button"
                aria-label={it.prompt || modelLabel(it)}
                aria-current={active ? "true" : undefined}
                data-testid={"content-modal-thumb-" + it.id}
                onClick={() => onSelect(it)}
                className={cn(
                  "relative h-14 w-10 shrink-0 cursor-pointer overflow-hidden rounded-lg border bg-[#1C1C1C] transition-all",
                  active
                    ? "border-white opacity-100 ring-2 ring-white"
                    : "border-white/15 opacity-60 hover:opacity-90",
                )}
              >
                {thumbDoc ? (
                  <span className="pointer-events-none flex size-full items-center justify-center overflow-hidden">
                    <CarouselThumb id={it.id} doc={thumbDoc} />
                  </span>
                ) : it.url ? (
                  it.kind === "image" ? (
                    <img src={it.url} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <video
                      src={it.url}
                      poster={isYappingRecording(it) ? (readYappingPreview(it.id)?.poster ?? it.posterUrl ?? undefined) : undefined}
                      muted
                      playsInline
                      preload="metadata"
                      className="size-full object-cover"
                    />
                  )
                ) : (
                  <span className="flex size-full items-center justify-center text-white/40">
                    {it.kind === "image" ? (
                      <ImageIcon className="size-3.5" aria-hidden="true" />
                    ) : it.kind === "carousel" ? (
                      <Images className="size-3.5" aria-hidden="true" />
                    ) : (
                      <Film className="size-3.5" aria-hidden="true" />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
