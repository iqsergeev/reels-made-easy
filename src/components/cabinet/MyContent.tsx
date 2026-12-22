import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Download, EyeOff, Eye, Image as ImageIcon, Send } from "lucide-react";
import type { ContentFilter } from "@/lib/content-models";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { contentModel } from "@/lib/content-models";
import { withDownloadName } from "@/lib/saved-video";
import { YAPPING_RECORDING_MODEL } from "@/lib/yapping-recording";
import { readYappingPreview, rememberYappingPreview } from "@/lib/yapping-preview-cache";
import { listGeneratedContent, scheduleGeneratedContent, setGeneratedHidden, updateCarousel, type GeneratedItem } from "@/lib/content.functions";
import { rescheduleCalendarReel } from "@/lib/calendar-reel.functions";
import { GENERATED_PLAN_KEY, generatedPlannedAt, mskDateKey } from "@/lib/mediaplan-send";
import { ToMediaplanButton, ToMediaplanDialog, toMediaplanCopy } from "./ToMediaplan";
import { CarouselPublishDialog } from "./CarouselPublishDialog";
import { carouselPublishStatusLabel, readCarouselPublishMeta } from "@/lib/carousel-publish";
import { matchesLibraryFilter, sortLibrary, type LibraryFilter } from "@/lib/mediaplan";
import { LibraryGrid, isReelReadyToPublish } from "./LibraryGrid";
import { ContentItemModal, type ModalContentEntry } from "./ContentItemModal";
import { HoverVideoThumb } from "./hover-video";
import { ReadyReelPreview } from "./ReadyReelPreview";
import { readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import { MyContentHeader } from "./MyContentTabs";
import { OverlayLibrary } from "./OverlayLibrary";
import { ContentGenerationPanel, type IncomingContentRef } from "./ContentGenerationPanel";
import { isCarouselBackground, parseDoc, type CarouselDoc } from "@/lib/carousel";

import { CarouselThumb, CarouselViewer, SlideEditDialog, runExport, useCarouselBackgrounds } from "./CarouselParts";

type Entry = { type: "gen"; at: number; item: GeneratedItem };

function aspectClass(aspect: string | null | undefined): string {
  switch (aspect) {
    case "4:5":
      return "aspect-[4/5]";
    case "1:1":
      return "aspect-square";
    case "16:9":
      return "aspect-video";
    case "3:4":
      return "aspect-[3/4]";
    case "2:3":
      return "aspect-[2/3]";
    case "4:3":
      return "aspect-[4/3]";
    case "21:9":
      return "aspect-[21/9]";
    default:
      return "aspect-[9/16]";
  }
}

/** Карточка записи Яппинга: сначала JPEG-кадр, видео грузится только при просмотре. */
function YappingThumb({ item }: { item: GeneratedItem }) {
  const local = readYappingPreview(item.id);
  const poster = local?.poster ?? item.posterUrl ?? undefined;
  const src = local?.videoUrl ?? item.url ?? "";
  const onPoster = useCallback((dataUrl: string) => {
    rememberYappingPreview(item.id, { poster: dataUrl });
    void import("@/lib/yapping-recording.functions")
      .then(({ saveYappingRecordingPoster }) => saveYappingRecordingPoster({ data: { id: item.id, dataUrl } }))
      .catch(() => undefined);
  }, [item.id]);
  if (!src) return null;
  return (
    <ReadyReelPreview
      src={src}
      poster={poster}
      onPoster={poster ? undefined : onPoster}
      controls={false}
      fit="contain"
      className="absolute inset-0 size-full"
    />
  );
}

/**
 * «Мой контент» - единая медиа-витрина:
 * один ряд фильтров сверху (Все / Видео / Картинки / Карусели / Скрытые / Подложки),
 * крупные карточки в сетке (4 колонки на десктопе, 2 на мобилке)
 * и почти полноэкранный поп-ап просмотра по клику.
 */
export function MyContent({
  items,
  nowMs,
  views,
  initialReelFilter = "all",
  reelCard,
  onOpenDay,
  onOpenChat,
  onOpenMediaplan,
  initialFilter,
  onOpenProduction,
}: {
  items: CabinetCalendarItem[];
  nowMs: number;
  views: ReadonlyMap<string, number>;
  initialReelFilter?: LibraryFilter;
  reelCard: (item: CabinetCalendarItem) => ReactNode;
  onOpenDay: (day: string) => void;
  /** Панели генерации в «Готовом контенте» больше нет (1.439), параметр оставлен для совместимости. */
  onOpenChat?: (() => void) | undefined;
  onOpenMediaplan?: (() => void) | undefined;
  /** С какой вкладки открыть. */
  initialFilter?: ContentFilter | undefined;
  /** Параметр оставлен для совместимости с вызовами кабинета. */
  onOpenProduction?: (() => void) | undefined;
}) {
  const t = useT();
  const c = t.myContent;
  const [filter, setFilter] = useState<ContentFilter>(
    initialFilter ?? (initialReelFilter === "all" ? "all" : "videos"),
  );
  const [readyOnly, setReadyOnly] = useState(false);
  const [showOverlays, setShowOverlays] = useState(false);
  const [generated, setGenerated] = useState<GeneratedItem[]>(() => readGeneratedCache()?.filter((g) => !isCarouselBackground(g)) ?? []);
  const [generatedLoaded, setGeneratedLoaded] = useState(() => readGeneratedCache() !== null);
  const [open, setOpen] = useState<GeneratedItem | null>(null);
  const [openReelId, setOpenReelId] = useState<string | null>(null);
  const [carouselModalOpen, setCarouselModalOpen] = useState(false);
  const [editSlide, setEditSlide] = useState<number | null>(null);
  const [planTarget, setPlanTarget] = useState<{ type: "gen"; item: GeneratedItem } | { type: "reel"; item: CabinetCalendarItem } | null>(null);
  const [publishTarget, setPublishTarget] = useState<GeneratedItem | null>(null);
  const [reelPlan, setReelPlan] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [incomingRef, setIncomingRef] = useState<IncomingContentRef | null>(null);

  const isGenReady = useCallback(
    (g: GeneratedItem) => (g.kind === "carousel" ? g.status !== "failed" : Boolean(g.url) && g.status !== "failed"),
    [],
  );

  const prevGeneratedRef = useRef<Map<string, GeneratedItem>>(new Map());
  useEffect(() => {
    const map = new Map<string, GeneratedItem>();
    for (const g of generated) map.set(g.id, g);
    prevGeneratedRef.current = map;
  }, [generated]);

  useEffect(() => {
    if (initialReelFilter !== "all") setFilter("videos");
  }, [initialReelFilter]);

  useEffect(() => {
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res.ok) setGenerated(res.items.filter((g) => !isCarouselBackground(g)));
        if (alive) setGeneratedLoaded(true);
      })
      .catch(() => {
        if (alive) setGeneratedLoaded(true);
      });
    const giveUp = window.setTimeout(() => {
      if (alive) setGeneratedLoaded(true);
    }, 6000);
    return () => {
      alive = false;
      window.clearTimeout(giveUp);
    };
  }, []);

  useEffect(() => {
    if (generatedLoaded) writeGeneratedCache(generated);
  }, [generated, generatedLoaded]);

  // Пока что-то генерируется, раз в 5 секунд обновляем список: готовый файл заменит плитку и покажет монохромный тост.
  const pending = generated.some((g) => g.live && (g.status === "queued" || g.status === "processing"));
  useEffect(() => {
    if (!pending) return;
    let alive = true;
    const id = window.setInterval(() => {
      listGeneratedContent()
        .then((res) => {
          if (!alive || !res.ok) return;
          const nextItems = res.items.filter((g) => !isCarouselBackground(g));
          const prevMap = prevGeneratedRef.current;
          for (const next of nextItems) {
            const prev = prevMap.get(next.id);
            if (prev && !isGenReady(prev) && (prev.status === "queued" || prev.status === "processing") && isGenReady(next)) {
              const readyMsg = next.kind === "image" ? c.imageReadyToast : c.videoReadyToast;
              toast(readyMsg, {
                position: "top-right",
                className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
              });
            }
          }
          setGenerated(nextItems);
        })
        .catch(() => undefined);
    }, 5000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [pending, isGenReady, c.imageReadyToast, c.videoReadyToast]);

  const statusText = (g: GeneratedItem) => (g.status === "failed" ? c.failed : g.live ? c.generating : c.queued);

  const visibleGen = useMemo(() => generated.filter((g) => !g.hidden), [generated]);
  const counts: Record<ContentFilter, number> = {
    all: visibleGen.length + items.length,
    images: visibleGen.filter((g) => g.kind === "image").length,
    carousels: visibleGen.filter((g) => g.kind === "carousel").length,
    videos: visibleGen.filter((g) => g.kind === "video" || g.kind === "avatar").length + items.length,
    hidden: generated.length - visibleGen.length,
  };

  const readyOnlyCount = useMemo(() => {
    const genReady = visibleGen.filter(isGenReady).length;
    const reelsReady = items.filter((it) => isReelReadyToPublish(it, nowMs)).length;
    return genReady + reelsReady;
  }, [visibleGen, items, nowMs, isGenReady]);

  const entries = useMemo<Entry[]>(() => {
    const base = filter === "hidden" ? generated.filter((g) => g.hidden) : visibleGen;
    const byKind = base.filter((g) =>
      filter === "images"
        ? g.kind === "image"
        : filter === "carousels"
          ? g.kind === "carousel"
          : filter === "videos"
            ? g.kind === "video" || g.kind === "avatar"
            : true,
    );
    const byReady = readyOnly && filter !== "hidden" ? byKind.filter(isGenReady) : byKind;
    const list: Entry[] = byReady.map((g) => ({ type: "gen", at: Date.parse(g.createdAt) || 0, item: g }));
    return list.sort((a, b) => b.at - a.at);
  }, [filter, generated, visibleGen, readyOnly, isGenReady]);

  const entryItems = useMemo(() => entries.map((e) => e.item), [entries]);

  const isYappingRecording = (g: GeneratedItem) => g.kind === "video" && g.model === YAPPING_RECORDING_MODEL;
  const modelLabel = (g: GeneratedItem) =>
    isYappingRecording(g) ? c.yappingRecording : g.params["expert"] === true ? c.kinds.expert.title : contentModel(g.model).name;
  const downloadProps = (g: GeneratedItem) => {
    if (!g.url || !isYappingRecording(g)) return { href: g.url ?? undefined, download: true };
    const name = /\.webm(?:[?#]|$)/i.test(g.url) ? "xreels-yapping.webm" : "xreels-yapping.mp4";
    return { href: withDownloadName(g.url, name), download: name };
  };
  const typeLabel = (g: GeneratedItem) =>
    g.kind === "image" ? c.typeImage : g.kind === "carousel" ? c.typeCarousel : g.kind === "avatar" ? c.typeAvatar : c.typeVideo;
  const resolution = (g: GeneratedItem) => {
    const p = g.params;
    return String((g.kind === "image" ? p["size"] : p["quality"]) ?? "");
  };
  const ago = (iso: string) => c.agoMinutes(Math.max(0, Math.floor((nowMs - (Date.parse(iso) || nowMs)) / 60000)));

  const toggleHidden = async (g: GeneratedItem) => {
    const hidden = !g.hidden;
    setGenerated((list) => list.map((x) => (x.id === g.id ? { ...x, hidden } : x)));
    if (open?.id === g.id) {
      setOpen(null);
      setCarouselModalOpen(false);
    }
    const res = await setGeneratedHidden({ data: { id: g.id, hidden } }).catch(() => ({ ok: false as const }));
    if (!res.ok) {
      setGenerated((list) => list.map((x) => (x.id === g.id ? { ...x, hidden: g.hidden } : x)));
      toast.error(c.error);
    }
  };

  const dateText = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleString(t.locale, { day: "numeric", month: "short" });
  };

  const carouselOf = (g: GeneratedItem): CarouselDoc | null => (g.kind === "carousel" ? parseDoc(g.params["carousel"]) : null);
  const saveCarouselDoc = async (g: GeneratedItem, doc: CarouselDoc): Promise<boolean> => {
    const res = await updateCarousel({ data: { id: g.id, doc } }).catch(() => null);
    if (!res?.ok) {
      toast.error(c.error);
      return false;
    }
    const params = { ...g.params, carousel: JSON.stringify(res.doc) };
    setGenerated((list) => list.map((x) => (x.id === g.id ? { ...x, params, prompt: res.doc.slides[0]?.title ?? x.prompt } : x)));
    setOpen((o) => (o && o.id === g.id ? { ...o, params } : o));
    return true;
  };
  const openDoc = open ? carouselOf(open) : null;
  const openBg = useCarouselBackgrounds(openDoc ? open!.id : null, openDoc);

  const openItemModal = (g: GeneratedItem) => {
    setOpenReelId(null);
    setOpen(g);
    setCarouselModalOpen(false);
  };

  const useItemAsRef = useCallback(
    (g: GeneratedItem) => {
      if (!g.url || isYappingRecording(g)) return;
      const kind = g.kind === "image" || g.kind === "carousel" ? "image" : "video";
      const name = g.prompt.slice(0, 24) || contentModel(g.model).name;
      setIncomingRef({ seq: Date.now() + Math.random(), kind, name, ref: g.url });
      toast(c.refAdded, {
        position: "top-right",
        className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
      });
    },
    [c.refAdded],
  );

  const planCopy = toMediaplanCopy(t.locale);

  const genCard = (g: GeneratedItem) => {
    const cdoc = carouselOf(g);
    const ready = isGenReady(g);
    const isGenerating = !ready && g.status !== "failed";
    const planned = ready ? generatedPlannedAt(g.params) : null;
    const carouselPub = cdoc ? readCarouselPublishMeta(g.params) : null;
    const title = cdoc ? cdoc.slides[0]?.title || g.prompt || c.typeCarousel : g.prompt || modelLabel(g);
    const subline = cdoc
      ? [dateText(g.createdAt), c.slidesCount(cdoc.slides.length)].filter(Boolean).join(" · ")
      : [dateText(g.createdAt), isYappingRecording(g) ? "" : modelLabel(g)].filter(Boolean).join(" · ");

    if (isGenerating) {
      return (
        <li key={g.id} className="min-w-0" data-testid="content-card">
          <div
            data-testid="content-card-generating"
            aria-busy="true"
            className={cn(
              "relative block w-full overflow-hidden rounded-[14px] border border-white/10 bg-[#1C1C1C]",
              aspectClass(g.aspect),
            )}
          >
            <span className="absolute inset-0 animate-pulse bg-white/[0.04]" aria-hidden="true" />
            <span
              data-testid="content-card-generating-badge"
              className="absolute bottom-2 left-2 inline-flex h-6 items-center rounded-full bg-black/65 px-2.5 text-[11px] font-medium text-white/90 backdrop-blur-sm"
            >
              {typeLabel(g)}
            </span>
          </div>
        </li>
      );
    }

    const bottomBadgeText = cdoc
      ? c.slidesCount(cdoc.slides.length)
      : g.status === "failed"
        ? c.failed
        : isYappingRecording(g)
          ? c.typeVideo
          : [modelLabel(g), resolution(g)].filter(Boolean).join(" ");
    const canUseAsRef = !cdoc && !isYappingRecording(g) && ready && Boolean(g.url);

    return (
      <li key={g.id} className="group/card relative min-w-0" data-testid="content-card">
        <button
          type="button"
          onClick={() => openItemModal(g)}
          data-testid={cdoc ? "content-card-carousel" : undefined}
          className="group block w-full min-w-0 cursor-pointer text-left focus-visible:outline-none"
        >
          <span
            className={cn(
              "relative block aspect-[9/16] w-full overflow-hidden rounded-[14px] border border-border bg-muted transition-colors group-hover:border-foreground/40",
              cdoc && "after:absolute after:bottom-3.5 after:right-0 after:top-3.5 after:w-1.5 after:rounded-l after:bg-white/35",
            )}
          >
            {cdoc ? (
              <span className="absolute inset-0 flex items-center justify-center bg-muted">
                <CarouselThumb id={g.id} doc={cdoc} />
              </span>
            ) : g.url ? (
              g.kind === "image" ? (
                <img
                  src={g.url}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              ) : isYappingRecording(g) ? (
                <YappingThumb item={g} />
              ) : (
                <HoverVideoThumb src={g.url} />
              )
            ) : null}

            {bottomBadgeText ? (
              <span
                className="absolute bottom-2 left-2 inline-flex h-6 max-w-[calc(100%-1rem)] items-center rounded-full bg-black/65 px-2.5 text-[11px] font-medium text-white backdrop-blur-sm"
                data-testid="content-card-model-badge"
              >
                <span className="truncate">{bottomBadgeText}</span>
              </span>
            ) : null}

            {planned ? (
              <span
                className="absolute bottom-2 right-2 inline-flex h-6 items-center rounded-full bg-black/65 px-2 text-[10.5px] font-medium text-white/90 backdrop-blur-sm"
                data-testid="content-card-planned"
              >
                {planCopy.planned}
              </span>
            ) : null}
          </span>

          <span className="block px-0.5 pt-2">
            <span className="block truncate text-[14px] font-semibold leading-snug text-foreground">{title}</span>
            {subline ? <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{subline}</span> : null}
          </span>
        </button>

        {ready && !g.hidden ? (
          <div className="flex flex-col gap-1.5">
            <ToMediaplanButton plannedAt={planned} locale={t.locale} onClick={() => setPlanTarget({ type: "gen", item: g })} />
            {cdoc ? (
              <button
                type="button"
                onClick={() => setPublishTarget(g)}
                data-testid="content-card-publish-carousel"
                className="inline-flex h-8 w-full min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-muted"
              >
                <Send className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {carouselPub?.status === "published"
                    ? carouselPublishStatusLabel("published", t.locale)
                    : carouselPub?.status === "failed"
                      ? t.locale.startsWith("en")
                        ? "Retry publish"
                        : "Повторить публикацию"
                      : t.locale.startsWith("en")
                        ? "Publish"
                        : "Опубликовать"}
                </span>
              </button>
            ) : null}
          </div>
        ) : null}

        <div
          data-testid="content-card-actions"
          className="absolute left-2 top-2 z-10 flex items-center gap-1 opacity-100 transition-opacity lg:opacity-0 lg:group-hover/card:opacity-100 lg:focus-within:opacity-100"
        >
          <button
            type="button"
            aria-label={g.hidden ? c.unhide : c.hide}
            title={g.hidden ? c.unhide : c.hide}
            data-testid="content-card-hide"
            onClick={(e) => {
              e.stopPropagation();
              void toggleHidden(g);
            }}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
          >
            {g.hidden ? <Eye className="size-3.5" aria-hidden="true" /> : <EyeOff className="size-3.5" aria-hidden="true" />}
          </button>
          {cdoc ? (
            <button
              type="button"
              aria-label={c.download}
              title={c.download}
              data-testid="content-card-download"
              onClick={(e) => {
                e.stopPropagation();
                if (cdoc.format === "ai") {
                  setOpen(g);
                  setCarouselModalOpen(true);
                } else {
                  void runExport("archive", cdoc);
                }
              }}
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
            >
              <Download className="size-3.5" aria-hidden="true" />
            </button>
          ) : g.url ? (
            <a
              aria-label={c.download}
              title={c.download}
              data-testid="content-card-download"
              onClick={(e) => e.stopPropagation()}
              {...downloadProps(g)}
              className="inline-flex size-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
            >
              <Download className="size-3.5" aria-hidden="true" />
            </a>
          ) : null}
          {canUseAsRef ? (
            <button
              type="button"
              aria-label={c.useAsRef}
              title={c.useAsRef}
              data-testid="content-card-use-ref"
              onClick={(e) => {
                e.stopPropagation();
                useItemAsRef(g);
              }}
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
            >
              <ImageIcon className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </li>
    );
  };

  const reelItems = useMemo(
    () => (reelPlan.size ? items.map((it) => (reelPlan.has(it.id) ? { ...it, scheduledFor: reelPlan.get(it.id)! } : it)) : items),
    [items, reelPlan],
  );
  const visibleReelItems = useMemo(() => {
    if (filter !== "all" && filter !== "videos") return [] as CabinetCalendarItem[];
    return sortLibrary(
      reelItems.filter(
        (it) =>
          matchesLibraryFilter(it, initialReelFilter, nowMs) &&
          (!readyOnly || isReelReadyToPublish(it, nowMs)),
      ),
      nowMs,
    );
  }, [filter, reelItems, initialReelFilter, nowMs, readyOnly]);

  const modalEntries = useMemo<ModalContentEntry[]>(
    () => [
      ...entryItems.map((item): ModalContentEntry => ({ kind: "gen", id: item.id, item })),
      ...visibleReelItems.map((item): ModalContentEntry => ({ kind: "reel", id: item.id, item })),
    ],
    [entryItems, visibleReelItems],
  );

  const openReel = openReelId ? (reelItems.find((it) => it.id === openReelId) ?? null) : null;
  const activeModalEntry: ModalContentEntry | null =
    open && !carouselModalOpen
      ? { kind: "gen", id: open.id, item: open }
      : openReel
        ? { kind: "reel", id: openReel.id, item: openReel }
        : null;
  const reelPlanAction = (it: CabinetCalendarItem) => {
    if (!it.url || it.publishStatus === "published") return null;
    const locked = it.publishStatus === "scheduled";
    return (
      <ToMediaplanButton
        plannedAt={it.scheduledFor || null}
        locale={t.locale}
        testId="to-mediaplan-reel"
        onClick={() => (locked && it.scheduledFor ? onOpenDay(mskDateKey(Date.parse(it.scheduledFor))) : setPlanTarget({ type: "reel", item: it }))}
      />
    );
  };
  const planTitle = (g: GeneratedItem) => {
    const d = carouselOf(g);
    return d ? d.slides[0]?.title || g.prompt : g.prompt || modelLabel(g);
  };
  const savePlan = async (iso: string | null) => {
    if (!planTarget) return { ok: false as const };
    if (planTarget.type === "gen") {
      const g = planTarget.item;
      const res = await scheduleGeneratedContent({ data: { id: g.id, scheduledFor: iso } }).catch(() => null);
      if (!res?.ok) return { ok: false as const };
      const apply = (x: GeneratedItem): GeneratedItem => {
        const params = { ...x.params };
        if (res.scheduledFor) params[GENERATED_PLAN_KEY] = res.scheduledFor;
        else delete params[GENERATED_PLAN_KEY];
        return { ...x, params };
      };
      setGenerated((list) => list.map((x) => (x.id === g.id ? apply(x) : x)));
      setOpen((o) => (o && o.id === g.id ? apply(o) : o));
      return { ok: true as const, scheduledFor: res.scheduledFor };
    }
    if (!iso) return { ok: false as const };
    const it = planTarget.item;
    const res = await rescheduleCalendarReel({ data: { outputId: it.id, scheduledFor: iso } }).catch(() => null);
    if (!res?.ok) return { ok: false as const };
    setReelPlan((m) => new Map(m).set(it.id, res.scheduledFor));
    return { ok: true as const, scheduledFor: res.scheduledFor };
  };
  const planTargetAt =
    planTarget?.type === "gen" ? generatedPlannedAt(planTarget.item.params) : planTarget?.item.scheduledFor || null;

  const galleryImages = useMemo(
    () => visibleGen.filter((g) => g.kind === "image" && Boolean(g.url)),
    [visibleGen],
  );

  return (
    <div className="mt-6 flex min-h-[calc(100dvh-7rem)] w-full min-w-0 flex-col" data-testid="my-content">
      <MyContentHeader
        active={showOverlays ? "overlays" : filter}
        activeFilter={filter}
        counts={counts}
        readyCount={counts.all}
        readyOnly={readyOnly}
        readyOnlyCount={readyOnlyCount}
        onPick={(tab) => {
          if (tab === "production") (onOpenChat ?? onOpenProduction)?.();
          else if (tab === "overlays") {
            setShowOverlays(true);
          } else {
            setShowOverlays(false);
            setFilter(tab);
            if (tab === "hidden") setReadyOnly(false);
          }
        }}
      />

      {showOverlays ? (
        <OverlayLibrary />
      ) : (
        <>
          {generatedLoaded && filter === "all" && counts.all === 0 && (onOpenChat ?? onOpenProduction) && (
            <div className="mt-6 max-w-[520px] rounded-2xl border border-border bg-card p-6" data-testid="content-ready-empty">
              <p className="text-[14px] leading-relaxed text-muted-foreground">{c.readyEmpty}</p>
              <button
                type="button"
                onClick={onOpenChat ?? onOpenProduction}
                className="mt-4 inline-flex h-10 cursor-pointer items-center justify-center rounded-full bg-foreground px-5 text-[14px] font-semibold text-background hover:opacity-90"
              >
                {c.readyEmptyAction}
              </button>
            </div>
          )}

          {!generatedLoaded && (
            <div className="mt-5" data-testid="content-grid-skeleton" aria-busy="true">
              <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4 sm:gap-y-5 lg:grid-cols-4">
                {[0, 1, 2, 3].map((k) => (
                  <li key={k} className="min-w-0">
                    <span className="block aspect-[9/16] w-full animate-pulse rounded-[14px] bg-muted" />
                    <span className="mt-2 block h-4 w-3/4 animate-pulse rounded bg-muted" />
                    <span className="mt-1.5 block h-3 w-1/2 animate-pulse rounded bg-muted" />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!generatedLoaded ? null : filter === "all" || filter === "videos" ? (
            <>
              {entries.length > 0 && (
                <ul
                  className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4 sm:gap-y-5 lg:grid-cols-4"
                  data-testid="content-grid"
                >
                  {entries.map((e) => (e.type === "gen" ? genCard(e.item) : null))}
                </ul>
              )}
              <LibraryGrid
                items={reelItems}
                planAction={reelPlanAction}
                nowMs={nowMs}
                views={views}
                initialFilter={initialReelFilter}
                onSelectReel={(reel) => {
                  setOpen(null);
                  setCarouselModalOpen(false);
                  setOpenReelId(reel.id);
                }}
                activeReelId={openReelId}
                readyOnly={readyOnly}
                hideFilters
              />
            </>
          ) : entries.length === 0 ? (
            filter === "hidden" ? (
              generatedLoaded && (
                <p
                  className="mt-6 max-w-[560px] rounded-2xl border border-border bg-card p-5 text-[14px] text-muted-foreground"
                  data-testid="content-empty"
                >
                  {c.emptyHidden}
                </p>
              )
            ) : null
          ) : (
            <ul
              className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4 sm:gap-y-5 lg:grid-cols-4"
              data-testid="content-grid"
            >
              {entries.map((e) => (e.type === "gen" ? genCard(e.item) : null))}
            </ul>
          )}
        </>
      )}

      {publishTarget && carouselOf(publishTarget) ? (
        <CarouselPublishDialog
          open={true}
          contentId={publishTarget.id}
          doc={carouselOf(publishTarget)!}
          params={publishTarget.params}
          locale={t.locale}
          onClose={() => setPublishTarget(null)}
          onPublished={(nextParams) => {
            const updated: GeneratedItem = { ...publishTarget, params: nextParams as GeneratedItem["params"] };
            setGenerated((list) => list.map((item) => (item.id === updated.id ? updated : item)));
            setPublishTarget(updated);
            if (open?.id === updated.id) setOpen(updated);
          }}
        />
      ) : null}

      <ToMediaplanDialog
        open={planTarget !== null}
        plannedAt={planTargetAt}
        title={planTarget ? (planTarget.type === "gen" ? planTitle(planTarget.item) : planTarget.item.hook) : undefined}
        locale={t.locale}
        nowMs={Date.now()}
        onClose={() => setPlanTarget(null)}
        onSave={(iso) => savePlan(iso)}
        onUnplan={planTarget?.type === "gen" ? () => savePlan(null) : undefined}
        onOpenMediaplan={
          planTargetAt
            ? () => onOpenDay(mskDateKey(Date.parse(planTargetAt)))
            : onOpenMediaplan
        }
      />

      {open && openDoc && carouselModalOpen && (
        <>
          <CarouselViewer
            doc={openDoc}
            bgState={openBg}
            createdText={ago(open.createdAt)}
            hidden={open.hidden}
            onClose={() => {
              setCarouselModalOpen(false);
              setEditSlide(null);
            }}
            onEdit={(i) => setEditSlide(i)}
            onHide={() => void toggleHidden(open)}
          />
          <SlideEditDialog
            doc={openDoc}
            index={editSlide}
            bgs={openBg.bgs}
            onClose={() => setEditSlide(null)}
            onSave={(slide, i) => {
              return saveCarouselDoc(open, { ...openDoc, slides: openDoc.slides.map((x, k) => (k === i ? slide : x)) });
            }}
          />
        </>
      )}

      <ContentItemModal
        entry={activeModalEntry}
        entries={modalEntries}
        onClose={() => {
          setOpen(null);
          setOpenReelId(null);
        }}
        onSelect={(ent) => {
          if (ent.kind === "reel") {
            setOpen(null);
            setCarouselModalOpen(false);
            setOpenReelId(ent.item.id);
          } else {
            setOpenReelId(null);
            setOpen(ent.item);
            setCarouselModalOpen(false);
          }
        }}
        onToggleHidden={(it) => void toggleHidden(it)}
        onUseAsRef={useItemAsRef}
        onEditCarousel={() => setCarouselModalOpen(true)}
        onPublishCarousel={(it) => setPublishTarget(it)}
        modelLabel={modelLabel}
        resolution={resolution}
        ago={ago}
        statusText={statusText}
        isGenReady={isGenReady}
        isYappingRecording={isYappingRecording}
        downloadProps={downloadProps}
        reelCard={reelCard}
        nowMs={nowMs}
        views={views}
        onOpenDay={onOpenDay}
      />

      <ContentGenerationPanel
        groups={["video", "image"]}
        showBannerLink={false}
        onOpenChat={onOpenChat ?? (() => undefined)}
        galleryImages={galleryImages}
        galleryItems={visibleGen}
        incomingRef={incomingRef}
        onCreated={(item) => {
          setGenerated((list) => [item, ...list.filter((x) => x.id !== item.id)]);
          setGeneratedLoaded(true);
        }}
      />
    </div>
  );
}
