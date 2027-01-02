import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  CalendarDays,
  ChevronLeft,
  Wand2,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Images,
  Layers,
  Loader2,
  Play,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { canPublishGenerationAsTemplate, type MyPublishedTemplateStatus } from "@/lib/community-templates";
import { resolveBrowserVideoUrl } from "@/integrations/supabase/browser-url";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { CAROUSEL_PRESETS, parseDoc, type CarouselDoc, type CarouselPresetMeta } from "@/lib/carousel";
import { updateCarousel } from "@/lib/carousel.functions";
import { importedSlideCount, importedSlideUrls, isImportedCarousel } from "@/lib/carousel-import-view";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import type { GeneratedItem } from "@/lib/content.functions";
import { formatSlotDay, formatSlotTime } from "@/lib/calendar-slots";
import { dayKeyOf, itemViews, planStatus, publishedAtMs } from "@/lib/mediaplan";
import { readYappingPreview } from "@/lib/yapping-preview-cache";
import { withVideoFirstFrameFragment } from "@/lib/video-preview";
import { calendarDeleteBlock } from "@/lib/calendar-reel-delete";
import { CarouselThumb, SlideCanvas, runExport, useCarouselBackgrounds } from "./CarouselParts";
import { ReelPosterPreview } from "./ReelPosterPreview";

export type ModalContentEntry =
  | { kind: "gen"; id: string; item: GeneratedItem }
  | { kind: "reel"; id: string; item: CabinetCalendarItem };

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
  entry,
  entries,
  onClose,
  onSelect,
  onToggleHidden,
  onDeleteGen,
  onDeleteReel,
  onUseAsRef,
  onUsePrompt,
  onEditCarousel,
  onPublishCarousel,
  templateStatus,
  onPublishTemplate,
  modelLabel,
  resolution,
  ago,
  statusText,
  isGenReady,
  isYappingRecording,
  downloadProps,
  downloadingId,
  onDownloadGen,
  reelCard,
  nowMs,
  views,
  onOpenDay,
}: {
  entry: ModalContentEntry | null;
  entries: readonly ModalContentEntry[];
  onClose: () => void;
  onSelect: (entry: ModalContentEntry) => void;
  onToggleHidden: (item: GeneratedItem) => void;
  onDeleteGen?: ((item: GeneratedItem) => Promise<boolean> | boolean) | undefined;
  onDeleteReel?: ((item: CabinetCalendarItem) => Promise<boolean> | boolean) | undefined;
  onUseAsRef: (item: GeneratedItem) => void;
  /** «Использовать промпт»: переносит промпт, модель и настройки в панель генерации. */
  onUsePrompt?: (item: GeneratedItem) => void;
  onEditCarousel: (item: GeneratedItem) => void;
  onPublishCarousel: (item: GeneratedItem) => void;
  templateStatus?: ((item: GeneratedItem) => MyPublishedTemplateStatus | null) | undefined;
  onPublishTemplate?: ((item: GeneratedItem) => void) | undefined;
  modelLabel: (item: GeneratedItem) => string;
  resolution: (item: GeneratedItem) => string;
  ago: (iso: string) => string;
  statusText: (item: GeneratedItem) => string;
  isGenReady: (item: GeneratedItem) => boolean;
  isYappingRecording: (item: GeneratedItem) => boolean;
  downloadProps: (item: GeneratedItem) => { href: string | undefined; download: string | boolean };
  downloadingId?: string | null;
  onDownloadGen?: (item: GeneratedItem, e?: { preventDefault: () => void; stopPropagation: () => void; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number }) => void;
  reelCard: (item: CabinetCalendarItem) => ReactNode;
  nowMs: number;
  views: ReadonlyMap<string, number>;
  onOpenDay: (day: string) => void;
}) {
  const t = useT();
  const c = t.myContent;
  const l = t.library;
  const [slideIndex, setSlideIndex] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [localCdoc, setLocalCdoc] = useState<CarouselDoc | null>(null);

  const genItem = entry?.kind === "gen" ? entry.item : null;
  const reelItem = entry?.kind === "reel" ? entry.item : null;

  const parsedCdoc: CarouselDoc | null = genItem && genItem.kind === "carousel" ? parseDoc(genItem.params["carousel"]) : null;
  const cdoc: CarouselDoc | null = localCdoc ?? parsedCdoc;
  const importedUrls: string[] = genItem && genItem.kind === "carousel" && isImportedCarousel(genItem.params) ? importedSlideUrls(genItem.params) : [];
  const importedTotal = genItem && importedUrls.length ? Math.max(importedUrls.length, importedSlideCount(genItem.params)) : 0;
  const bgState = useCarouselBackgrounds(cdoc && genItem ? genItem.id : null, cdoc);

  const handleModalPresetSwitch = (meta: CarouselPresetMeta) => {
    if (!cdoc || !genItem) return;
    const nextDoc: CarouselDoc = { ...cdoc, preset: meta.id, palette: meta.palette, font: meta.font };
    setLocalCdoc(nextDoc);
    void updateCarousel({ data: { id: genItem.id, doc: nextDoc } })
      .then((res) => {
        if (!res?.ok) toast.error("Не получилось сохранить шаблон");
      })
      .catch(() => toast.error("Не получилось сохранить шаблон"));
  };

  useEffect(() => {
    setSlideIndex(0);
    setConfirmDelete(false);
    setDeleting(false);
    setLocalCdoc(null);
  }, [entry?.id]);

  useEffect(() => {
    if (!entry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (entries.length <= 1) return;
        const idx = entries.findIndex((x) => x.kind === entry.kind && x.id === entry.id);
        if (idx < 0) return;
        e.preventDefault();
        const nextIdx = e.key === "ArrowLeft" ? (idx - 1 + entries.length) % entries.length : (idx + 1) % entries.length;
        const next = entries[nextIdx];
        if (next) onSelect(next);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [entry, entries, onClose, onSelect]);

  if (!entry) return null;

  const reelKindLabel = (it: CabinetCalendarItem) =>
    it.kind === "reach"
      ? t.calendar.typeReach
      : it.kind === "expert"
        ? t.calendar.typeExpert
        : it.kind === "cuts"
          ? t.calendar.typeCuts
          : it.style === "scenario"
            ? t.calendar.typeScenario
            : t.calendar.typeRegular;

  const reelStatusOf = (it: CabinetCalendarItem): { text: string; tone: "ready" | "published" | "failed" | "draft" } | null => {
    const s = planStatus(it, nowMs);
    const day = (iso: string) => formatSlotDay(iso, t.locale);
    if (s === "published") {
      const at = publishedAtMs(it);
      return {
        text: Number.isFinite(at) ? l.statusPublished(day(new Date(at).toISOString())) : l.statusPublishedNoDate,
        tone: "published",
      };
    }
    if (s === "queued") {
      return { text: l.statusQueued(`${day(it.scheduledFor)}, ${formatSlotTime(it.scheduledFor, t.locale)}`), tone: "ready" };
    }
    if (s === "planned") {
      return { text: l.statusPlanned(`${day(it.scheduledFor)}, ${formatSlotTime(it.scheduledFor, t.locale)}`), tone: "ready" };
    }
    if (s === "unplanned") return null;
    if (s === "failed") return { text: l.statusFailed, tone: "failed" };
    return { text: l.statusMissed, tone: "failed" };
  };

  const copyText = async (text: string, okMsg: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast(okMsg, {
        position: "top-right",
        className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
      });
    } catch {
      toast.error(c.error);
    }
  };

  const ariaLabel = reelItem
    ? reelItem.hook || reelKindLabel(reelItem)
    : genItem
      ? cdoc
        ? c.typeCarousel
        : modelLabel(genItem)
      : l.title;

  const createdIso = reelItem ? reelItem.createdAt : genItem!.createdAt;
  const fullDate = createdIso ? fullDateLabel(createdIso, t.locale) : "";

  const reelStatus = reelItem ? reelStatusOf(reelItem) : null;
  const reelViews = reelItem ? itemViews(reelItem, views) : null;
  const reelDay = reelItem ? dayKeyOf(reelItem.scheduledFor) : null;
  const reelDotClass =
    reelStatus?.tone === "ready" || reelStatus?.tone === "published"
      ? "bg-white"
      : reelStatus?.tone === "failed"
        ? "bg-white/30"
        : "bg-neutral-400";

  const ready = genItem ? isGenReady(genItem) : false;
  const yapping = genItem ? isYappingRecording(genItem) : false;
  const canUseAsRef = Boolean(genItem && !cdoc && !yapping && ready && genItem.url);
  const hashtags = genItem && !cdoc && genItem.prompt ? extractHashtags(genItem.prompt) : [];
  const resText = genItem ? resolution(genItem) : "";
  const durationVal = genItem
    ? typeof genItem.params["duration"] === "number"
      ? genItem.params["duration"]
      : Number(genItem.params["duration"] || 0)
    : 0;
  const hasDuration = Boolean(genItem && !cdoc && (genItem.kind === "video" || genItem.kind === "avatar") && Number.isFinite(durationVal) && durationVal > 0);
  const safeSlideIndex = cdoc ? Math.min(slideIndex, Math.max(0, (importedTotal || cdoc.slides.length) - 1)) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      data-testid="content-item-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-3 backdrop-blur-md overflow-x-hidden sm:p-6"
    >
      <div
        data-testid="content-detail"
        className="relative flex min-h-0 w-full max-w-[1160px] flex-1 flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#141414] text-white shadow-2xl max-h-[calc(100dvh-7.5rem)] max-md:overflow-y-auto max-md:overflow-x-hidden max-md:overscroll-contain md:flex-row"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={l.close}
          title={l.close}
          data-testid="content-modal-close"
          className="absolute right-3 top-3 z-20 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:bg-white/15"
        >
          <X className="size-4" aria-hidden="true" />
        </button>

        <aside
          data-testid="content-modal-info"
          className={cn(
            "flex w-full shrink-0 flex-col gap-3.5 overflow-y-auto border-white/10 p-4 max-md:order-2 max-md:overflow-visible md:border-b-0 md:border-r md:p-5",
            reelItem ? "md:w-[320px]" : "md:w-[252px]",
          )}
        >
          {reelItem ? (
            <>
              <div className="pr-8 md:pr-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    data-testid="content-modal-model"
                    className="inline-flex h-6 items-center rounded-full bg-white/15 px-2.5 text-[12px] font-medium text-white"
                  >
                    {reelKindLabel(reelItem)}
                  </span>
                  {reelViews !== null ? (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-white/10 px-2.5 text-[12px] font-medium text-white/75">
                      <Eye className="size-3.5" aria-hidden="true" />
                      {l.views(reelViews.toLocaleString(t.locale))}
                    </span>
                  ) : null}
                </div>
                {createdIso ? (
                  <time
                    dateTime={createdIso}
                    title={fullDate}
                    data-testid="content-modal-date"
                    className="mt-2 block text-[12px] font-medium text-white/55"
                  >
                    {ago(createdIso)}
                  </time>
                ) : null}
              </div>

              <h2 className="text-[15px] font-semibold leading-snug text-white">
                {reelItem.hook || reelKindLabel(reelItem)}
              </h2>

              {reelStatus ? (
                <div className="inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[12px] font-medium text-white/85">
                  <span className={cn("size-1.5 shrink-0 rounded-full", reelDotClass)} aria-hidden="true" />
                  <span className="truncate">{reelStatus.text}</span>
                </div>
              ) : null}

              {reelDay ? (
                <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-white/45">
                    {l.outLabel}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenDay(reelDay);
                    }}
                    className="mt-1 inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-white underline underline-offset-2 hover:text-white/80"
                  >
                    <CalendarDays className="size-3.5" aria-hidden="true" /> {t.chatFlow.openInCalendar}
                  </button>
                </div>
              ) : null}

              {reelItem.caption ? (
                <div className="min-w-0 border-t border-white/10 pt-3">
                  <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-[13px] leading-relaxed text-white/80">
                    {reelItem.caption}
                  </p>
                  <button
                    type="button"
                    onClick={() => void copyText(reelItem.caption, c.captionCopied)}
                    className="mt-2 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 text-[12px] font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <Copy className="size-3.5" aria-hidden="true" />
                    {c.copyCaption}
                  </button>
                </div>
              ) : null}

              <div data-testid="library-panel" className="border-t border-white/10 pt-3 max-md:order-[-2] max-md:border-t-0 max-md:pt-0">
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/45">
                  {l.actionsLabel}
                </div>
                {reelCard(reelItem)}
              </div>
              {onDeleteReel && !calendarDeleteBlock(reelItem.publishStatus) ? (
                <div className="border-t border-white/10 pt-3 max-md:order-[-1] max-md:border-b max-md:pb-3.5">
                  {confirmDelete ? (
                    <div
                      data-testid="content-modal-delete-confirm-box"
                      className="rounded-xl border border-white/20 bg-white/[0.06] p-2.5"
                    >
                      <p className="text-[12px] font-medium text-white/90">{c.deleteConfirmPrompt}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          data-testid="content-modal-delete-cancel"
                          disabled={deleting}
                          onClick={() => setConfirmDelete(false)}
                          className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-transparent px-2.5 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
                        >
                          {c.cancel}
                        </button>
                        <button
                          type="button"
                          data-testid="content-modal-delete-confirm"
                          disabled={deleting}
                          onClick={async () => {
                            setDeleting(true);
                            try {
                              await onDeleteReel(reelItem);
                            } finally {
                              setDeleting(false);
                              setConfirmDelete(false);
                            }
                          }}
                          className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg bg-white px-2.5 text-[12px] font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                        >
                          {c.delete}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="content-modal-delete"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 text-[13px] font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      {c.delete}
                    </button>
                  )}
                </div>
              ) : null}
            </>
          ) : genItem ? (
            <>
              <div className="pr-8 md:pr-0">
                <time
                  dateTime={genItem.createdAt}
                  title={fullDate}
                  data-testid="content-modal-date"
                  className="block text-[12px] font-medium text-white/55"
                >
                  {ago(genItem.createdAt)}
                </time>
              </div>

              {!cdoc && genItem.prompt ? (
                <div className="min-w-0">
                  <p
                    data-testid="content-modal-prompt"
                    className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words text-[13.5px] leading-relaxed text-white/90"
                  >
                    {genItem.prompt}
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
                    {cdoc.slides[safeSlideIndex]?.title || genItem.prompt || c.typeCarousel}
                  </p>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-testid="content-modal-model"
                  className="inline-flex h-6 items-center rounded-full bg-white/15 px-2.5 text-[12px] font-medium text-white"
                >
                  {cdoc ? c.typeCarousel : modelLabel(genItem)}
                </span>
              </div>

              <dl data-testid="content-modal-params" className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-white/10 pt-3 text-[12px]">
                {resText ? (
                  <div>
                    <dt className="text-white/45">{c.quality}</dt>
                    <dd className="mt-0.5 font-medium text-white">{resText}</dd>
                  </div>
                ) : null}
                {genItem.aspect ? (
                  <div>
                    <dt className="text-white/45">{c.aspect}</dt>
                    <dd className="mt-0.5 font-medium text-white">{genItem.aspect}</dd>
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
                    <dd className="mt-0.5 font-medium text-white">{c.slidesCount(importedTotal || cdoc.slides.length)}</dd>
                  </div>
                ) : null}
              </dl>

              <div data-testid="content-modal-actions" className="mt-auto flex flex-col gap-2 pt-2 max-md:order-first max-md:mt-0 max-md:border-b max-md:border-white/10 max-md:pb-3.5 max-md:pt-0">
                {cdoc ? (
                  <>
                    {genItem.url ? (
                      <button
                        type="button"
                        data-testid="content-detail-use-ref"
                        onClick={() => {
                          onUseAsRef(genItem);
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
                      onClick={() => {
                        const u = importedUrls[safeSlideIndex];
                        if (u) window.open(u, "_blank", "noopener");
                        else void runExport("slide", cdoc, safeSlideIndex, bgState.bgs);
                      }}
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-white px-3 text-[13px] font-semibold text-black transition-opacity hover:opacity-90"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      {c.downloadSlide}
                    </button>
                    <button
                      type="button"
                      data-testid="content-modal-download"
                      onClick={() =>
                        importedUrls.length
                          ? onEditCarousel(genItem)
                          : cdoc.format === "ai"
                            ? onEditCarousel(genItem)
                            : void runExport("archive", cdoc, 0, bgState.bgs)
                      }
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      {c.downloadArchive}
                    </button>
                    {!importedUrls.length ? (
                    <>
                    <button
                      type="button"
                      data-testid="content-modal-edit-slides"
                      onClick={() => onEditCarousel(genItem)}
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                    >
                      <Layers className="size-3.5" aria-hidden="true" />
                      {c.editSlides}
                    </button>
                    <div className="flex min-w-0 flex-col gap-1.5" data-testid="content-modal-preset-picker">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-white/55">
                        {t.locale.startsWith("en") ? "Carousel template" : "Шаблон карусели"}
                      </span>
                      <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {CAROUSEL_PRESETS.map((p) => {
                          const active = (cdoc.preset ?? "editorial") === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              data-testid={"content-modal-preset-" + p.id}
                              onClick={() => handleModalPresetSwitch(p)}
                              className={cn(
                                "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border pr-2.5 pl-1 text-[11px] font-semibold whitespace-nowrap transition-colors",
                                active
                                  ? "border-white bg-white text-black"
                                  : "border-white/15 bg-white/5 text-white hover:border-white/35",
                              )}
                            >
                              <img src={p.previewSrc} alt="" loading="lazy" aria-hidden="true" className="h-6 w-5 shrink-0 rounded object-cover" />
                              <span>{p.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    </>
                    ) : null}
                    <button
                      type="button"
                      data-testid="content-detail-publish-carousel"
                      onClick={() => onPublishCarousel(genItem)}
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                    >
                      <Send className="size-3.5" aria-hidden="true" />
                      {t.locale.startsWith("en") ? "Publish carousel" : "Опубликовать карусель"}
                    </button>
                    <button
                      type="button"
                      data-testid="content-modal-hide"
                      onClick={() => onToggleHidden(genItem)}
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 text-[13px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      {genItem.hidden ? <Eye className="size-3.5" aria-hidden="true" /> : <EyeOff className="size-3.5" aria-hidden="true" />}
                      {genItem.hidden ? c.unhide : c.hide}
                    </button>
                    {onDeleteGen ? (
                      confirmDelete ? (
                        <div
                          data-testid="content-modal-delete-confirm-box"
                          className="rounded-xl border border-white/20 bg-white/[0.06] p-2.5"
                        >
                          <p className="text-[12px] font-medium text-white/90">{c.deleteConfirmPrompt}</p>
                          <div className="mt-2 flex items-center gap-2">
                            <button
                              type="button"
                              data-testid="content-modal-delete-cancel"
                              disabled={deleting}
                              onClick={() => setConfirmDelete(false)}
                              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-transparent px-2.5 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
                            >
                              {c.cancel}
                            </button>
                            <button
                              type="button"
                              data-testid="content-modal-delete-confirm"
                              disabled={deleting}
                              onClick={async () => {
                                setDeleting(true);
                                try {
                                  await onDeleteGen(genItem);
                                } finally {
                                  setDeleting(false);
                                  setConfirmDelete(false);
                                }
                              }}
                              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg bg-white px-2.5 text-[12px] font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              {c.delete}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-testid="content-modal-delete"
                          onClick={() => setConfirmDelete(true)}
                          className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 text-[13px] font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          {c.delete}
                        </button>
                      )
                    ) : null}
                  </>
                ) : (
                  <>
                    {canUseAsRef ? (
                      <button
                        type="button"
                        data-testid="content-detail-use-ref"
                        onClick={() => {
                          onUseAsRef(genItem);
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
                      aria-busy={downloadingId === genItem.id}
                      onClick={onDownloadGen ? (e) => onDownloadGen(genItem, e) : undefined}
                      {...downloadProps(genItem)}
                      className={cn(
                        "inline-flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-white px-3 text-[13px] font-semibold text-black transition-opacity hover:opacity-90",
                        (!genItem.url || downloadingId === genItem.id) && "pointer-events-none opacity-60",
                      )}
                    >
                      {downloadingId === genItem.id ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="size-3.5" aria-hidden="true" />
                      )}
                      {c.download}
                    </a>
                    {onPublishTemplate && canPublishGenerationAsTemplate(genItem) ? (() => {
                      const pub = templateStatus?.(genItem) ?? null;
                      const en = t.locale.startsWith("en");
                      const label =
                        pub?.status === "approved"
                          ? en
                            ? "In templates"
                            : "В шаблонах"
                          : pub?.status === "pending"
                            ? en
                              ? "Moderation"
                              : "На модерации"
                            : en
                              ? "Publish to templates"
                              : "Разместить в шаблонах";
                      return (
                        <button
                          type="button"
                          data-testid="content-modal-publish-template"
                          onClick={() => onPublishTemplate(genItem)}
                          className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/15 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/20"
                        >
                          <Sparkles className="size-3.5" aria-hidden="true" />
                          {label}
                        </button>
                      );
                    })() : null}
                    {genItem.prompt && onUsePrompt ? (
                      <button
                        type="button"
                        data-testid="content-modal-use-prompt"
                        onClick={() => {
                          onUsePrompt(genItem);
                          onClose();
                        }}
                        className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/15 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/20"
                      >
                        <Wand2 className="size-3.5" aria-hidden="true" />
                        {c.usePrompt}
                      </button>
                    ) : null}
                    {genItem.prompt ? (
                      <button
                        type="button"
                        data-testid="content-modal-copy-prompt"
                        onClick={() => void copyText(genItem.prompt, c.promptCopied)}
                        className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                      >
                        <Copy className="size-3.5" aria-hidden="true" />
                        {c.copyPrompt}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      data-testid="content-modal-hide"
                      onClick={() => onToggleHidden(genItem)}
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 text-[13px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      {genItem.hidden ? <Eye className="size-3.5" aria-hidden="true" /> : <EyeOff className="size-3.5" aria-hidden="true" />}
                      {genItem.hidden ? c.unhide : c.hide}
                    </button>
                    {onDeleteGen ? (
                      confirmDelete ? (
                        <div
                          data-testid="content-modal-delete-confirm-box"
                          className="rounded-xl border border-white/20 bg-white/[0.06] p-2.5"
                        >
                          <p className="text-[12px] font-medium text-white/90">{c.deleteConfirmPrompt}</p>
                          <div className="mt-2 flex items-center gap-2">
                            <button
                              type="button"
                              data-testid="content-modal-delete-cancel"
                              disabled={deleting}
                              onClick={() => setConfirmDelete(false)}
                              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-transparent px-2.5 text-[12px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
                            >
                              {c.cancel}
                            </button>
                            <button
                              type="button"
                              data-testid="content-modal-delete-confirm"
                              disabled={deleting}
                              onClick={async () => {
                                setDeleting(true);
                                try {
                                  await onDeleteGen(genItem);
                                } finally {
                                  setDeleting(false);
                                  setConfirmDelete(false);
                                }
                              }}
                              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg bg-white px-2.5 text-[12px] font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
                            >
                              {c.delete}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          data-testid="content-modal-delete"
                          onClick={() => setConfirmDelete(true)}
                          className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-transparent px-3 text-[13px] font-semibold text-white/75 transition-colors hover:bg-white/10 hover:text-white"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          {c.delete}
                        </button>
                      )
                    ) : null}
                  </>
                )}
              </div>
            </>
          ) : null}
        </aside>

        <div
          data-testid="content-modal-media"
          className="relative flex min-h-[240px] flex-1 items-center max-md:order-1 max-md:h-[min(58dvh,520px)] max-md:flex-none max-md:shrink-0 justify-center overflow-hidden bg-black/55 p-3 sm:p-5"
        >
          {reelItem ? (
            reelItem.url ? (
              <ReelPosterPreview
                key={reelItem.id}
                outputId={reelItem.id}
                src={reelItem.url}
                posterUrl={reelItem.posterUrl}
                fit="contain"
                controls
                fallbackTitle={reelItem.hook}
                className="size-full max-h-full max-w-full rounded-xl"
              />
            ) : reelItem.posterUrl ? (
              <img src={reelItem.posterUrl} alt="" className="max-h-full max-w-full rounded-xl object-contain" />
            ) : (
              <div className="flex size-full items-center justify-center text-white/45">
                <Play className="size-8" aria-hidden="true" />
              </div>
            )
          ) : genItem ? (
            cdoc ? (
              <div className="relative flex h-full w-full items-center justify-center">
                <div className="w-full max-w-[440px]">
                  {importedUrls.length ? (
                    <img
                      src={importedUrls[safeSlideIndex]}
                      alt=""
                      className="mx-auto max-h-[70dvh] w-full rounded-lg object-contain"
                      data-testid="content-modal-imported-slide"
                    />
                  ) : (
                  <SlideCanvas
                    doc={cdoc}
                    index={safeSlideIndex}
                    scale={0.6}
                    aspect={genItem.aspect === "1:1" ? "1:1" : genItem.aspect === "4:5" ? "4:5" : "3:4"}
                    bg={bgState.bgs[safeSlideIndex]}
                    status={bgState.statuses[safeSlideIndex]}
                  />
                  )}
                </div>
                {cdoc.slides.length > 1 ? (
                  <>
                    <button
                      type="button"
                      aria-label={c.prevItem}
                      data-testid="content-modal-slide-prev"
                      onClick={() => setSlideIndex((i) => (i - 1 + (importedTotal || cdoc.slides.length)) % (importedTotal || cdoc.slides.length))}
                      className="absolute left-2 top-1/2 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:bg-white/15"
                    >
                      <ChevronLeft className="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={c.nextItem}
                      data-testid="content-modal-slide-next"
                      onClick={() => setSlideIndex((i) => (i + 1) % (importedTotal || cdoc.slides.length))}
                      className="absolute right-2 top-1/2 inline-flex size-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/70 text-white transition-colors hover:bg-white/15"
                    >
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </button>
                    <span
                      data-testid="content-modal-carousel-counter"
                      className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-3 py-1 text-[12px] font-semibold text-white backdrop-blur-sm"
                    >
                      {safeSlideIndex + 1} / {importedTotal || cdoc.slides.length}
                    </span>
                  </>
                ) : null}
              </div>
            ) : genItem.url ? (
              genItem.kind === "image" ? (
                <img
                  key={genItem.id}
                  // Превью (JPEG до 720 px, ~100 КБ) вместо оригинала 7-13 МБ: открывается сразу.
                  // Оригинал остаётся в «Скачать». Если превью недоступно - показываем оригинал.
                  src={genItem.posterUrl || genItem.url}
                  alt=""
                  decoding="async"
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (genItem.url && el.dataset["fallback"] !== "1") {
                      el.dataset["fallback"] = "1";
                      el.src = genItem.url;
                    }
                  }}
                  className="max-h-full max-w-full rounded-xl object-contain"
                />
              ) : (
                (() => {
                  const vPoster = yapping
                    ? (readYappingPreview(genItem.id)?.poster ?? genItem.posterUrl ?? undefined)
                    : (genItem.posterUrl ?? undefined);
                  return (
                    <video
                      key={genItem.id}
                      src={withVideoFirstFrameFragment(resolveBrowserVideoUrl(genItem.url), vPoster)}
                      poster={vPoster}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-h-full max-w-full rounded-xl bg-black object-contain"
                    />
                  );
                })()
              )
            ) : (
              <div className="flex size-full items-center justify-center p-6 text-center text-[13.5px] font-medium text-white/60">
                {statusText(genItem)}
              </div>
            )
          ) : null}
        </div>
      </div>

      {entries.length > 0 ? (
        <div
          data-testid="content-modal-strip"
          className="mt-3 flex max-w-full shrink-0 items-center gap-2 overflow-x-auto px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {entries.map((ent) => {
            const active = ent.kind === entry.kind && ent.id === entry.id;
            if (ent.kind === "reel") {
              const r = ent.item;
              return (
                <button
                  key={`reel-${r.id}`}
                  type="button"
                  aria-label={r.hook || reelKindLabel(r)}
                  aria-current={active ? "true" : undefined}
                  data-testid={"content-modal-thumb-" + r.id}
                  onClick={() => onSelect(ent)}
                  className={cn(
                    "relative h-14 w-10 shrink-0 cursor-pointer overflow-hidden rounded-lg border bg-[#1C1C1C] transition-all",
                    active
                      ? "border-white opacity-100 ring-2 ring-white"
                      : "border-white/15 opacity-60 hover:opacity-90",
                  )}
                >
                  {r.posterUrl ? (
                    <img src={r.posterUrl} alt="" loading="lazy" className="size-full object-cover" />
                  ) : r.url ? (
                    <video
                      src={withVideoFirstFrameFragment(resolveBrowserVideoUrl(r.url), r.posterUrl)}
                      muted
                      playsInline
                      preload="none"
                      className="size-full object-cover"
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center text-white/40">
                      <Film className="size-3.5" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            }
            const it = ent.item;
            const thumbDoc = it.kind === "carousel" ? parseDoc(it.params["carousel"]) : null;
            return (
              <button
                key={`gen-${it.id}`}
                type="button"
                aria-label={it.prompt || modelLabel(it)}
                aria-current={active ? "true" : undefined}
                data-testid={"content-modal-thumb-" + it.id}
                onClick={() => onSelect(ent)}
                className={cn(
                  "relative h-14 w-10 shrink-0 cursor-pointer overflow-hidden rounded-lg border bg-[#1C1C1C] transition-all",
                  active
                    ? "border-white opacity-100 ring-2 ring-white"
                    : "border-white/15 opacity-60 hover:opacity-90",
                )}
              >
                {thumbDoc && isImportedCarousel(it.params) ? (
                  <img src={importedSlideUrls(it.params)[0]} alt="" loading="lazy" className="size-full object-cover" />
                ) : thumbDoc ? (
                  <span className="pointer-events-none flex size-full items-center justify-center overflow-hidden">
                    <CarouselThumb id={it.id} doc={thumbDoc} />
                  </span>
                ) : it.url ? (
                  it.kind === "image" ? (
                    <img
                      src={it.posterUrl || it.url}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        const el = e.currentTarget;
                        if (it.url && el.dataset["fallback"] !== "1") {
                          el.dataset["fallback"] = "1";
                          el.src = it.url;
                        }
                      }}
                      className="size-full object-cover"
                    />
                  ) : (
                    (() => {
                      const tPoster = isYappingRecording(it)
                        ? (readYappingPreview(it.id)?.poster ?? it.posterUrl ?? undefined)
                        : (it.posterUrl ?? undefined);
                      return tPoster ? (
                        <img src={tPoster} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
                      ) : (
                        <video
                          src={withVideoFirstFrameFragment(resolveBrowserVideoUrl(it.url), tPoster)}
                          muted
                          playsInline
                          preload="none"
                          className="size-full object-cover"
                        />
                      );
                    })()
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
