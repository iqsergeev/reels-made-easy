import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Download, EyeOff, Eye, Film, Image as ImageIcon, ImagePlus, Images, Layers, Send, UserRound } from "lucide-react";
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
import type { LibraryFilter } from "@/lib/mediaplan";
import { LibraryGrid, isReelReadyToPublish } from "./LibraryGrid";
import { ContentItemDrawer, type DrawerStatusTone } from "./ContentItemDrawer";
import { HoverVideoThumb } from "./hover-video";
import { ReadyReelPreview } from "./ReadyReelPreview";
import { readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import { MyContentHeader } from "./MyContentTabs";
import { OverlayLibrary } from "./OverlayLibrary";
import { ContentGenerationPanel, type IncomingContentRef } from "./ContentGenerationPanel";
import { isCarouselBackground, parseDoc, type CarouselDoc } from "@/lib/carousel";

import { CarouselThumb, CarouselViewer, SlideEditDialog, runExport, useCarouselBackgrounds } from "./CarouselParts";

type Entry = { type: "gen"; at: number; item: GeneratedItem };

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

function extractHashtags(text: string): string[] {
  const matches = text.match(/#[\p{L}\p{N}_-]+/gu);
  return matches ? Array.from(new Set(matches)) : [];
}

/**
 * «Мой контент» (Вариант 1 — единая медиа-витрина):
 * один ряд фильтров сверху (Все / Видео / Картинки / Карусели / Скрытые + «Готово к выходу»),
 * крупные вертикальные карточки 9:16 (4 колонки на десктопе, 2 на мобилке)
 * и выдвижная шторка действий по клику.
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
  /** С какой вкладки открыть (переход из «Производства» на «Карусели» и т.п.). */
  initialFilter?: ContentFilter | undefined;
  /** Вкладка «Производство» (бывший «Цех»): кабинет открывает экран производства. */
  onOpenProduction?: (() => void) | undefined;
}) {
  const t = useT();
  const c = t.myContent;
  const [filter, setFilter] = useState<ContentFilter>(
    initialFilter ?? (initialReelFilter === "all" ? "all" : "videos"),
  );
  const [readyOnly, setReadyOnly] = useState(false);
  const [showOverlays, setShowOverlays] = useState(false);
  // Прошлый список из памяти вкладки (переход «Производство» ↔ «Готовый контент»): без него всё грузилось заново и прыгало.
  const [generated, setGenerated] = useState<GeneratedItem[]>(() => readGeneratedCache()?.filter((g) => !isCarouselBackground(g)) ?? []);
  // Список генераций уже загружен: до этого пустую заглушку не показываем, чтобы она не мигала.
  const [generatedLoaded, setGeneratedLoaded] = useState(() => readGeneratedCache() !== null);
  const [open, setOpen] = useState<GeneratedItem | null>(null);
  const [carouselModalOpen, setCarouselModalOpen] = useState(false);
  const [editSlide, setEditSlide] = useState<number | null>(null);
  /** «В медиаплан»: что сейчас ставим в план (готовый контент или ролик). */
  const [planTarget, setPlanTarget] = useState<{ type: "gen"; item: GeneratedItem } | { type: "reel"; item: CabinetCalendarItem } | null>(null);
  const [publishTarget, setPublishTarget] = useState<GeneratedItem | null>(null);
  /** Слоты роликов, поставленные отсюда, - сразу видны без перезагрузки. */
  const [reelPlan, setReelPlan] = useState<ReadonlyMap<string, string>>(() => new Map());
  /** Референс, переданный с карточки или из шторки в нижнюю плашку генерации. */
  const [incomingRef, setIncomingRef] = useState<IncomingContentRef | null>(null);

  useEffect(() => {
    if (initialReelFilter !== "all") setFilter("videos");
  }, [initialReelFilter]);

  useEffect(() => {
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res.ok) setGenerated(res.items.filter((g) => !isCarouselBackground(g)));
        // Сбой списка не должен прятать готовые ролики: заглушку снимаем в любом случае.
        if (alive) setGeneratedLoaded(true);
      })
      .catch(() => {
        if (alive) setGeneratedLoaded(true);
      });
    // Сервер молчит слишком долго - показываем то, что есть.
    const giveUp = window.setTimeout(() => {
      if (alive) setGeneratedLoaded(true);
    }, 6000);
    return () => {
      alive = false;
      window.clearTimeout(giveUp);
    };
  }, []);

  // Держим список в памяти вкладки: следующий вход в «Готовый контент» показывает его сразу.
  useEffect(() => {
    if (generatedLoaded) writeGeneratedCache(generated);
  }, [generated, generatedLoaded]);

  // Пока что-то генерируется, раз в 5 секунд обновляем список: готовый файл появится сам.
  const pending = generated.some((g) => g.live && (g.status === "queued" || g.status === "processing"));
  useEffect(() => {
    if (!pending) return;
    let alive = true;
    const id = window.setInterval(() => {
      listGeneratedContent()
        .then((res) => {
          if (alive && res.ok) setGenerated(res.items);
        })
        .catch(() => undefined);
    }, 5000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [pending]);

  const statusText = (g: GeneratedItem) => (g.status === "failed" ? c.failed : g.live ? c.generating : c.queued);
  const isGenReady = (g: GeneratedItem) => (g.kind === "carousel" ? g.status !== "failed" : Boolean(g.url) && g.status !== "failed");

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
  }, [visibleGen, items, nowMs]);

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
  }, [filter, generated, visibleGen, readyOnly]);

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

  const KindIcon = (g: GeneratedItem) => (g.kind === "image" ? ImageIcon : g.kind === "carousel" ? Images : g.kind === "avatar" ? UserRound : Film);

  const genTone = (g: GeneratedItem): DrawerStatusTone => {
    if (g.status === "failed") return "failed";
    if (isGenReady(g)) return "ready";
    return "draft";
  };

  const dotClass = (tone: DrawerStatusTone) =>
    tone === "ready" ? "bg-white" : tone === "failed" ? "bg-white/30" : "bg-white/60";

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

  const openItemDrawer = (g: GeneratedItem) => {
    setOpen(g);
    setCarouselModalOpen(false);
  };

  const useItemAsRef = useCallback(
    (g: GeneratedItem) => {
      if (!g.url || g.kind === "carousel") return;
      const kind = g.kind === "image" ? "image" : "video";
      const name = g.prompt.slice(0, 24) || contentModel(g.model).name;
      setIncomingRef({ seq: Date.now() + Math.random(), kind, name, ref: g.url });
      toast(c.refAdded);
    },
    [c.refAdded],
  );

  const genCard = (g: GeneratedItem) => {
    const Icon = KindIcon(g);
    const cdoc = carouselOf(g);
    const ready = isGenReady(g);
    const planned = ready ? generatedPlannedAt(g.params) : null;
    const carouselPub = cdoc ? readCarouselPublishMeta(g.params) : null;
    const tone = genTone(g);
    const title = cdoc ? cdoc.slides[0]?.title || g.prompt || c.typeCarousel : g.prompt || modelLabel(g);
    const subline = cdoc
      ? [dateText(g.createdAt), c.slidesCount(cdoc.slides.length)].filter(Boolean).join(" · ")
      : [dateText(g.createdAt), isYappingRecording(g) ? "" : modelLabel(g)].filter(Boolean).join(" · ");

    const modelBadgeText = !cdoc && !isYappingRecording(g) ? [modelLabel(g), resolution(g)].filter(Boolean).join(" · ") : "";
    const canUseAsRef = !cdoc && ready && Boolean(g.url);

    return (
      <li key={g.id} className="group/card relative min-w-0" data-testid="content-card">
        <button
          type="button"
          onClick={() => openItemDrawer(g)}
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
            ) : (
              <Icon
                className="absolute left-1/2 top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
            )}

            <span className="absolute left-2 top-2 flex max-w-[calc(100%-6.5rem)] flex-col items-start gap-1">
              <span className="inline-flex h-6 max-w-full items-center gap-1.5 rounded-full bg-black/65 px-2.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                <Icon className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {cdoc ? `${typeLabel(g)} · ${cdoc.slides.length}` : typeLabel(g)}
                </span>
              </span>
              {modelBadgeText ? (
                <span
                  className="inline-flex h-5 max-w-full items-center rounded-full bg-[#2E2E2E]/90 px-2 text-[10.5px] font-medium text-white/90 backdrop-blur-sm"
                  data-testid="content-card-model-badge"
                >
                  <span className="truncate">{modelBadgeText}</span>
                </span>
              ) : null}
            </span>

            <span
              className="absolute bottom-2 left-2 inline-flex h-6 max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full bg-black/65 px-2.5 text-[11px] font-semibold text-white backdrop-blur-sm"
              data-testid={planned ? "content-card-planned" : "content-card-status"}
            >
              <span className={cn("size-1.5 shrink-0 rounded-full", dotClass(tone))} aria-hidden="true" />
              <span className="truncate">{carouselPub && carouselPub.status !== "none" ? carouselPublishStatusLabel(carouselPub.status, t.locale) : planned ? planCopy.planned : ready ? c.statusReady : statusText(g)}</span>
            </span>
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

        <div className="absolute right-2 top-2 flex items-center gap-1 opacity-100 transition-opacity lg:opacity-0 lg:group-hover/card:opacity-100 lg:focus-within:opacity-100">
          {canUseAsRef ? (
            <button
              type="button"
              aria-label={c.useAsRef}
              title={c.useAsRef}
              data-testid="content-card-use-ref"
              onClick={() => useItemAsRef(g)}
              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
            >
              <ImagePlus className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
          {!cdoc && g.url ? (
            <a
              aria-label={c.download}
              title={c.download}
              {...downloadProps(g)}
              className="inline-flex size-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
            >
              <Download className="size-3.5" aria-hidden="true" />
            </a>
          ) : null}
          <button
            type="button"
            aria-label={g.hidden ? c.unhide : c.hide}
            title={g.hidden ? c.unhide : c.hide}
            data-testid="content-card-hide"
            onClick={() => void toggleHidden(g)}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
          >
            {g.hidden ? <Eye className="size-3.5" aria-hidden="true" /> : <EyeOff className="size-3.5" aria-hidden="true" />}
          </button>
        </div>
      </li>
    );
  };

  const planCopy = toMediaplanCopy(t.locale);
  const reelItems = useMemo(
    () => (reelPlan.size ? items.map((it) => (reelPlan.has(it.id) ? { ...it, scheduledFor: reelPlan.get(it.id)! } : it)) : items),
    [items, reelPlan],
  );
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

  const openHashtags = open && !openDoc ? extractHashtags(open.prompt) : [];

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
        onToggleReadyOnly={() => setReadyOnly((v) => !v)}
        onCreate={onOpenChat ?? onOpenProduction}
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
        onOpenMediaplan={onOpenMediaplan}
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
            reelCard={reelCard}
            onOpenDay={onOpenDay}
            readyOnly={readyOnly}
          />
        </>
      ) : entries.length === 0 ? (
        // Пустые «Картинки» и «Карусели» - без плашки «Тут пока пусто...»; в «Скрытых» остаётся «Скрытого контента нет.».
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

      <ContentItemDrawer
        open={Boolean(open && !carouselModalOpen)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setOpen(null);
        }}
        kindLabel={open ? (isYappingRecording(open) ? c.yappingRecording : typeLabel(open)) : ""}
        title={
          open
            ? openDoc
              ? openDoc.slides[0]?.title || open.prompt || c.typeCarousel
              : open.prompt || modelLabel(open)
            : ""
        }
        statusText={open ? (isGenReady(open) ? c.statusReady : statusText(open)) : ""}
        statusTone={open ? genTone(open) : "draft"}
        bodyTestId="content-detail"
        preview={
          open ? (
            openDoc ? (
              <div className="flex size-full items-center justify-center bg-muted">
                <CarouselThumb id={open.id} doc={openDoc} />
              </div>
            ) : open.url ? (
              open.kind === "image" ? (
                <img src={open.url} alt="" className="size-full object-cover" />
              ) : (
                <video
                  src={open.url}
                  poster={isYappingRecording(open) ? (readYappingPreview(open.id)?.poster ?? open.posterUrl ?? undefined) : undefined}
                  controls
                  playsInline
                  className="size-full object-contain bg-black"
                />
              )
            ) : (
              <div className="flex size-full items-center justify-center p-4 text-center text-[13px] font-semibold text-muted-foreground">
                {statusText(open)}
              </div>
            )
          ) : null
        }
        meta={
          open ? (
            <span className="inline-flex h-6 items-center rounded-full bg-muted px-2.5 text-[12px] font-medium text-muted-foreground">
              {openDoc
                ? [ago(open.createdAt), c.slidesCount(openDoc.slides.length)].filter(Boolean).join(" · ")
                : [ago(open.createdAt), isYappingRecording(open) ? "" : modelLabel(open), resolution(open)]
                    .filter(Boolean)
                    .join(" · ")}
            </span>
          ) : null
        }
        footer={
          open ? (
            openDoc ? (
              <div className="grid gap-2">
                <button
                  type="button"
                  onClick={() => setCarouselModalOpen(true)}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-foreground px-4 text-[14px] font-semibold text-background transition-opacity hover:opacity-90"
                >
                  <Layers className="size-4" aria-hidden="true" />
                  {c.editSlides}
                </button>
                <button
                  type="button"
                  onClick={() => setPublishTarget(open)}
                  data-testid="content-detail-publish-carousel"
                  className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-[var(--pill)] px-4 text-[13.5px] font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  <Send className="size-4" aria-hidden="true" />
                  {t.locale.startsWith("en") ? "Publish carousel" : "Опубликовать карусель"}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openDoc.format === "ai"
                        ? setCarouselModalOpen(true)
                        : void runExport("archive", openDoc)
                    }
                    className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-[13.5px] font-semibold text-foreground hover:border-foreground/40"
                  >
                    <Download className="size-4" aria-hidden="true" />
                    {c.downloadArchive}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleHidden(open)}
                    className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-[13.5px] font-semibold text-foreground hover:border-foreground/40"
                  >
                    {open.hidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
                    {open.hidden ? c.unhide : c.hide}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid gap-2">
                {open.url && isGenReady(open) ? (
                  <button
                    type="button"
                    onClick={() => {
                      useItemAsRef(open);
                      setOpen(null);
                    }}
                    data-testid="content-detail-use-ref"
                    className="inline-flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-[#2E2E2E] px-4 text-[13.5px] font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    <ImagePlus className="size-4" aria-hidden="true" />
                    {c.useAsRef}
                  </button>
                ) : null}
                <div className="grid grid-cols-2 gap-2">
                  <a
                    {...downloadProps(open)}
                    className={cn(
                      "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-foreground px-4 text-[14px] font-semibold text-background transition-opacity hover:opacity-90",
                      !open.url && "pointer-events-none opacity-50",
                    )}
                  >
                    <Download className="size-4" aria-hidden="true" />
                    {c.download}
                  </a>
                  <button
                    type="button"
                    onClick={() => void toggleHidden(open)}
                    className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border bg-card px-4 text-[14px] font-semibold text-foreground hover:border-foreground/40"
                  >
                    {open.hidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
                    {open.hidden ? c.unhide : c.hide}
                  </button>
                </div>
              </div>
            )
          ) : null
        }
      >
        {open && !openDoc && open.prompt ? (
          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-muted-foreground">{c.captionLabel}</div>
            <p className="whitespace-pre-wrap rounded-xl border border-border bg-muted/40 p-3 text-[13.5px] leading-relaxed text-foreground">
              {open.prompt}
            </p>
          </div>
        ) : null}

        {openHashtags.length > 0 ? (
          <div>
            <div className="mb-1.5 text-[12px] font-semibold text-muted-foreground">{c.hashtagsLabel}</div>
            <div className="flex flex-wrap gap-1.5">
              {openHashtags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex rounded-lg bg-[var(--pill)] px-2.5 py-1 text-[12.5px] font-medium text-foreground"
                >
                  {tag}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </ContentItemDrawer>

      <ContentGenerationPanel
        groups={["image", "video", "avatar"]}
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
