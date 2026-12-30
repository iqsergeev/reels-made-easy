import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Download, EyeOff, Eye, Images, Image as ImageIcon, Loader2, RotateCcw, Send, Sparkles, Trash2 } from "lucide-react";
import type { ContentFilter } from "@/lib/content-models";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { contentModel } from "@/lib/content-models";
import { withDownloadName } from "@/lib/saved-video";
import { downloadContentFile } from "@/lib/content-download-client";
import { YAPPING_RECORDING_MODEL } from "@/lib/yapping-recording";
import { readYappingPreview, rememberYappingPreview } from "@/lib/yapping-preview-cache";
import { formatGenerationFailureReason } from "@/lib/generation-failure-reason";
import { deleteGeneratedContent, listGeneratedContent, regenerateGeneration, scheduleGeneratedContent, setGeneratedHidden, updateCarousel, type GeneratedItem } from "@/lib/content.functions";
import { getMyCredits } from "@/lib/credits.functions";
import { updateLiveCredits } from "@/lib/oki-chat-activity";
import { listAudioReferences, type AudioRefItem } from "@/lib/audio-refs.functions";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { SAFARI_FIRST_FRAME_TIME } from "@/lib/video-preview";
import { markContentItemGenerating, markContentItemSeen, removeContentItemActivity, syncGeneratedItems, useMyContentActivity } from "@/lib/my-content-activity";
import { rescheduleCalendarReel } from "@/lib/calendar-reel.functions";
import { GENERATED_PLAN_KEY, generatedPlannedAt, mskDateKey } from "@/lib/mediaplan-send";
import { ToMediaplanButton, ToMediaplanDialog, toMediaplanCopy } from "./ToMediaplan";
import { CarouselPublishDialog } from "./CarouselPublishDialog";
import { CommunityTemplatePublishModal } from "./CommunityTemplatePublishModal";
import { canPublishGenerationAsTemplate, type MyPublishedTemplateStatus } from "@/lib/community-templates";
import { listCommunityTemplates, listMyCommunityTemplates } from "@/lib/community-templates.functions";
import { CommunityTemplatesSection } from "./CommunityTemplatesSection";
import { TrendingVideoTemplatesSection } from "./TrendingVideoTemplatesSection";
import { OneClickVideoTemplatesSection } from "./OneClickVideoTemplatesSection";
import { TrendingImageTemplatesSection } from "./TrendingImageTemplatesSection";
import { carouselPublishStatusLabel, readCarouselPublishMeta } from "@/lib/carousel-publish";
import { matchesLibraryFilter, sortLibrary, type LibraryFilter } from "@/lib/mediaplan";
import { LibraryGrid, isReelReadyToPublish } from "./LibraryGrid";
import { ContentItemModal, type ModalContentEntry } from "./ContentItemModal";
import { HoverVideoThumb } from "./hover-video";
import { keepStableMediaUrls } from "@/lib/video-preview";
import { ReadyReelPreview } from "./ReadyReelPreview";
import { readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import { MyContentHeader } from "./MyContentTabs";
import { CarouselImportDialog, carouselImportButtonLabel } from "./CarouselImportDialog";
import { ImportedCarouselViewer } from "./ImportedCarouselView";
import { importedSlideCount, importedSlideUrls, isImportedCarousel } from "@/lib/carousel-import-view";
import { OverlayLibrary } from "./OverlayLibrary";
import { MyAvatars } from "./MyAvatars";
import { AvatarCreationButton } from "./AvatarCreationEntry";
import { AVATAR_CREATION_CHANGED } from "@/lib/avatar-creation-events";
import { VideoStitchSubtitlesModal } from "./VideoStitchSubtitlesModal";
import { ContentGenerationPanel, type IncomingAvatarRef, type IncomingContentPrompt, type IncomingContentRef } from "./ContentGenerationPanel";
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
function ImageThumb({ src, fallbackSrc }: { src: string; fallbackSrc: string }) {
  const [useFallback, setUseFallback] = useState(false);
  const effective = useFallback || !src ? fallbackSrc : src;
  return (
    <img
      src={effective}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => {
        if (!useFallback && src !== fallbackSrc) setUseFallback(true);
      }}
      className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
}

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
  onDeleteReel,
  initialOverlays = false,
  admin = false,
}: {
  /** Админ видит очередь модерации шаблонов сообщества. */
  admin?: boolean;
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
  /** Сразу открыть вкладку «Подложки». */
  initialOverlays?: boolean | undefined;
  /** Параметр оставлен для совместимости с вызовами кабинета. */
  onOpenProduction?: (() => void) | undefined;
  /** Удаление ролика из «Моего контента». */
  onDeleteReel?: ((id: string) => Promise<{ ok: boolean; error?: string }>) | undefined;
}) {
  const t = useT();
  const c = t.myContent;
  const [filter, setFilter] = useState<ContentFilter>(
    initialFilter ?? "all",
  );
  const [readyOnly, setReadyOnly] = useState(false);
  const [showOverlays, setShowOverlays] = useState(Boolean(initialOverlays));
  useEffect(() => {
    if (initialOverlays) {
      setShowTemplates(false);
      setShowOverlays(true);
    }
  }, [initialOverlays]);
  const [showTemplates, setShowTemplates] = useState(false);
  // На вкладке «Шаблоны» панель генерации скрыта и открывается только после выбора шаблона для неё.
  const [templatesPanelOpen, setTemplatesPanelOpen] = useState(false);
  const [showAvatars, setShowAvatars] = useState(false);
  const [incomingAvatar, setIncomingAvatar] = useState<IncomingAvatarRef | null>(null);
  const [avatarsReload, setAvatarsReload] = useState(0);
  useEffect(() => {
    const onChange = () => setAvatarsReload((n) => n + 1);
    window.addEventListener(AVATAR_CREATION_CHANGED, onChange);
    return () => window.removeEventListener(AVATAR_CREATION_CHANGED, onChange);
  }, []);
  const [templatesPending, setTemplatesPending] = useState(0);
  useEffect(() => {
    let alive = true;
    if (typeof listCommunityTemplates === "function") {
      listCommunityTemplates()
        .then((res) => {
          if (alive && res?.ok) setTemplatesPending(res.isAdmin ? res.pending.length : 0);
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, []);
  const [generated, setGenerated] = useState<GeneratedItem[]>(() => readGeneratedCache()?.filter((g) => !isCarouselBackground(g)) ?? []);
  const [generatedLoaded, setGeneratedLoaded] = useState(() => readGeneratedCache() !== null);
  const [savedAudioRefs, setSavedAudioRefs] = useState<AudioRefItem[]>([]);
  const [open, setOpen] = useState<GeneratedItem | null>(null);
  const [openReelId, setOpenReelId] = useState<string | null>(null);
  const [carouselModalOpen, setCarouselModalOpen] = useState(false);
  const [carouselImportOpen, setCarouselImportOpen] = useState(false);
  const [editSlide, setEditSlide] = useState<number | null>(null);
  const [planTarget, setPlanTarget] = useState<{ type: "gen"; item: GeneratedItem } | { type: "reel"; item: CabinetCalendarItem } | null>(null);
  const [publishTarget, setPublishTarget] = useState<GeneratedItem | null>(null);
  const [publishedTemplates, setPublishedTemplates] = useState<Record<string, MyPublishedTemplateStatus>>({});
  const [publishTemplateTarget, setPublishTemplateTarget] = useState<GeneratedItem | null>(null);
  const [reelPlan, setReelPlan] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [incomingRef, setIncomingRef] = useState<IncomingContentRef | null>(null);
  const [incomingPrompt, setIncomingPrompt] = useState<IncomingContentPrompt | null>(null);
  const openTemplatesPanel = (next: IncomingContentPrompt) => {
    setTemplatesPanelOpen(true);
    setIncomingPrompt(next);
  };
  const [deletedReelIds, setDeletedReelIds] = useState<ReadonlySet<string>>(() => new Set());
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "gen"; item: GeneratedItem } | { kind: "reel"; item: CabinetCalendarItem } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [stitchOpen, setStitchOpen] = useState(false);
  const contentActivity = useMyContentActivity();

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
    if (typeof listAudioReferences === "function") {
      listAudioReferences()
        .then((res) => {
          if (alive && res?.ok) setSavedAudioRefs(res.items);
        })
        .catch(() => undefined);
    }
    if (typeof listMyCommunityTemplates === "function") {
      listMyCommunityTemplates()
        .then((res) => {
          if (alive && res?.ok) setPublishedTemplates(res.byGenerationId);
        })
        .catch(() => undefined);
    }
    listGeneratedContent()
      .then((res) => {
        if (alive && res.ok) {
          const filtered = res.items.filter((g) => !isCarouselBackground(g));
          setGenerated(filtered);
          syncGeneratedItems(filtered);
        }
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
          let anyFailed = false;
          for (const next of nextItems) {
            const prev = prevMap.get(next.id);
            if (prev && (prev.status === "queued" || prev.status === "processing") && next.status === "failed") {
              anyFailed = true;
            }
            if (prev && !isGenReady(prev) && (prev.status === "queued" || prev.status === "processing") && isGenReady(next)) {
              const readyMsg = next.kind === "image" ? c.imageReadyToast : c.videoReadyToast;
              toast(readyMsg, {
                position: "top-right",
                className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
              });
            }
          }
          if (anyFailed) {
            void getMyCredits()
              .then((cr) => {
                if (cr.ok) updateLiveCredits(cr.credits);
              })
              .catch(() => undefined);
          }
          setGenerated((prevItems) => keepStableMediaUrls(prevItems, nextItems));
          syncGeneratedItems(nextItems);
        })
        .catch(() => undefined);
    }, 5000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [pending, isGenReady, c.imageReadyToast, c.videoReadyToast]);

  const failLang = t.locale.startsWith("en") ? "en" : "ru";
  const failReason = (g: GeneratedItem) => formatGenerationFailureReason(g.error, failLang);
  const statusText = (g: GeneratedItem) => (g.status === "failed" ? failReason(g) : g.live ? c.generating : c.queued);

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
    g.model === "video-template" ? (t.locale.startsWith("en") ? "Template video" : "Видео по шаблону") : g.model === "story-video" ? "Сюжетный ролик" : isYappingRecording(g) ? c.yappingRecording : g.params["expert"] === true ? c.kinds.expert.title : contentModel(g.model).name;
  const downloadProps = (g: GeneratedItem) => {
    if (g.downloadUrl) {
      return { href: g.downloadUrl, download: true };
    }
    if (!g.url) return { href: undefined, download: true };
    const safeUrl = resolveBrowserStorageUrl(g.url);
    if (!isYappingRecording(g)) return { href: safeUrl, download: true };
    const name = /\.webm(?:[?#]|$)/i.test(safeUrl) ? "xreels-yapping.webm" : "xreels-yapping.mp4";
    return { href: withDownloadName(safeUrl, name), download: name };
  };
  const handleDownloadGenerated = async (g: GeneratedItem, e?: { preventDefault: () => void; stopPropagation: () => void; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; button?: number }) => {
    e?.stopPropagation();
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (typeof e.button === "number" && e.button !== 0))) return;
    e?.preventDefault();
    const props = downloadProps(g);
    if (!props.href || downloadingId === g.id) return;
    setDownloadingId(g.id);
    try {
      const res = await downloadContentFile({
        url: props.href,
        ...(typeof props.download === "string" ? { filename: props.download } : {}),
      });
      if (!res.ok) toast.error(c.downloadError);
    } finally {
      setDownloadingId((cur) => (cur === g.id ? null : cur));
    }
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
    markContentItemSeen(g.id);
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
  const regenLabel = t.locale.startsWith("en") ? "Generate again" : "Сгенерировать заново";
  const [regenBusy, setRegenBusy] = useState<string | null>(null);
  const regenerate = async (g: GeneratedItem) => {
    if (regenBusy) return;
    setRegenBusy(g.id);
    const en = t.locale.startsWith("en");
    try {
      const res = await regenerateGeneration({ data: { id: g.id } });
      if (!res.ok) {
        const err = (res as { error?: string }).error;
        toast.error(
          err === "insufficient_credits"
            ? en ? "Not enough credits" : "Не хватает кредитов"
            : err === "already_in_progress"
              ? c.alreadyInProgress
              : err === "subscription" || err === "later"
              ? en ? "Needs a subscription" : "Нужна подписка"
              : en ? "Could not start, try again later" : "Не получилось запустить, попробуй чуть позже",
        );
        return;
      }
      if (typeof (res as { creditsBalance?: number }).creditsBalance === "number") {
        updateLiveCredits({ balance: (res as { creditsBalance: number }).creditsBalance });
      }
      const fresh = (res as { items: GeneratedItem[] }).items;
      setGenerated((list) => [...fresh, ...list.filter((x) => !fresh.some((f) => f.id === x.id))]);
    } catch {
      toast.error(en ? "Could not start, try again later" : "Не получилось запустить, попробуй чуть позже");
    } finally {
      setRegenBusy(null);
    }
  };

  const genCard = (g: GeneratedItem) => {
    const cdoc = carouselOf(g);
    const ready = isGenReady(g);
    const isGenerating = !ready && g.status !== "failed";
    const planned = ready ? generatedPlannedAt(g.params) : null;
    const carouselPub = cdoc ? readCarouselPublishMeta(g.params) : null;
    const title = cdoc ? cdoc.slides[0]?.title || g.prompt || c.typeCarousel : g.prompt || modelLabel(g);
    const subline = cdoc
      ? [dateText(g.createdAt), c.slidesCount(isImportedCarousel(g.params) ? importedSlideCount(g.params) : cdoc.slides.length)].filter(Boolean).join(" · ")
      : [dateText(g.createdAt), isYappingRecording(g) ? "" : modelLabel(g)].filter(Boolean).join(" · ");

    if (isGenerating) {
      const creatingLabel =
        g.kind === "image"
          ? c.creatingImage
          : g.kind === "carousel"
            ? c.creatingCarousel
            : c.creatingVideo;
      return (
        <li key={g.id} className="min-w-0" data-testid="content-card">
          <div
            data-testid="content-card-generating"
            aria-busy="true"
            className={cn(
              "relative block w-full overflow-hidden rounded-[14px] border border-white/15 bg-[#161616]",
              aspectClass(g.aspect),
            )}
          >
            <span className="xreels-card-shimmer pointer-events-none absolute inset-0" aria-hidden="true" />
            <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-4 text-center">
              <span className="relative inline-flex size-4 items-center justify-center" aria-hidden="true">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-white/35" />
                <span className="relative inline-flex size-2 rounded-full bg-white/90" />
              </span>
              <span
                data-testid="content-card-generating-status"
                className="text-[12.5px] font-semibold leading-snug text-white/90"
              >
                {creatingLabel}
              </span>
              <span className="max-w-full truncate text-[11px] font-medium text-white/50">
                {modelLabel(g)}
              </span>
            </span>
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
      ? c.slidesCount(isImportedCarousel(g.params) ? importedSlideCount(g.params) : cdoc.slides.length)
      : g.status === "failed"
        ? failReason(g)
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
            {cdoc && isImportedCarousel(g.params) ? (
              <span className="absolute inset-0 flex items-center justify-center bg-black">
                {importedSlideUrls(g.params)[0] ? (
                  <img src={importedSlideUrls(g.params)[0]} alt="" loading="lazy" className="size-full object-contain" data-testid="content-card-imported-carousel" />
                ) : (
                  <Images className="size-6 text-white/40" aria-hidden="true" />
                )}
              </span>
            ) : cdoc ? (
              <span className="absolute inset-0 flex items-center justify-center bg-muted">
                <CarouselThumb id={g.id} doc={cdoc} />
              </span>
            ) : g.url ? (
              g.kind === "image" ? (
                <ImageThumb src={g.posterUrl || g.url} fallbackSrc={g.url} />
              ) : isYappingRecording(g) ? (
                <YappingThumb item={g} />
              ) : (
                <HoverVideoThumb src={g.url} poster={g.posterUrl ?? undefined} previewTime={SAFARI_FIRST_FRAME_TIME} />
              )
            ) : null}

            {contentActivity.unseenReadyIds.has(g.id) ? (
              <span
                data-testid="content-card-new-badge"
                className="pointer-events-none absolute right-2 top-2 z-10 inline-flex h-5 items-center rounded-full bg-white px-2 text-[10.5px] font-semibold text-black shadow-sm"
              >
                {c.newBadge}
              </span>
            ) : null}

            {bottomBadgeText ? (
              <span
                className={
                  g.status === "failed" && !cdoc
                    ? "absolute bottom-2 left-2 inline-flex max-w-[calc(100%-1rem)] items-center rounded-xl bg-black/75 px-2.5 py-1 text-[11px] font-medium leading-snug text-white backdrop-blur-sm"
                    : "absolute bottom-2 left-2 inline-flex h-6 max-w-[calc(100%-1rem)] items-center rounded-full bg-black/65 px-2.5 text-[11px] font-medium text-white backdrop-blur-sm"
                }
                data-testid="content-card-model-badge"
              >
                <span className={g.status === "failed" && !cdoc ? "line-clamp-2 break-words" : "truncate"}>{bottomBadgeText}</span>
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

        {g.status === "failed" && !cdoc && (g.kind === "video" || g.kind === "image") && !isYappingRecording(g) ? (
          <button
            type="button"
            onClick={() => void regenerate(g)}
            disabled={regenBusy !== null}
            data-testid="content-card-regenerate"
            className="mt-1.5 inline-flex h-8 w-full min-w-0 items-center justify-center gap-1.5 rounded-full border border-border px-3 text-[12.5px] font-semibold text-foreground transition-colors hover:bg-white/5 disabled:opacity-60"
          >
            {regenBusy === g.id ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <RotateCcw className="size-3.5" aria-hidden="true" />}
            <span className="truncate">{regenLabel}</span>
          </button>
        ) : null}
        {ready && !g.hidden ? (
          <div className="flex flex-col gap-1.5">
            <ToMediaplanButton plannedAt={planned} locale={t.locale} onClick={() => setPlanTarget({ type: "gen", item: g })} />
            {canPublishGenerationAsTemplate(g) ? (() => {
              const pub = publishedTemplates[g.id];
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
                  onClick={() => setPublishTemplateTarget(g)}
                  data-testid="content-card-publish-template"
                  className={cn(
                    "inline-flex h-8 w-full min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-muted",
                    pub && pub.status !== "rejected" ? "bg-[var(--pill)]" : "bg-card",
                  )}
                >
                  <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })() : null}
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
                if (isImportedCarousel(g.params)) {
                  setOpen(g);
                  setCarouselModalOpen(true);
                } else if (cdoc.format === "ai") {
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
              aria-busy={downloadingId === g.id}
              title={c.download}
              data-testid="content-card-download"
              onClick={(e) => void handleDownloadGenerated(g, e)}
              {...downloadProps(g)}
              className={cn(
                "inline-flex size-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85",
                downloadingId === g.id && "pointer-events-none opacity-75",
              )}
            >
              {downloadingId === g.id ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-3.5" aria-hidden="true" />
              )}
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
          <button
            type="button"
            aria-label={c.delete}
            title={c.delete}
            data-testid="content-card-delete"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget({ kind: "gen", item: g });
            }}
            className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </li>
    );
  };

  const reelItems = useMemo(() => {
    const alive = deletedReelIds.size ? items.filter((it) => !deletedReelIds.has(it.id)) : items;
    return reelPlan.size ? alive.map((it) => (reelPlan.has(it.id) ? { ...it, scheduledFor: reelPlan.get(it.id)! } : it)) : alive;
  }, [items, reelPlan, deletedReelIds]);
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
  const advanceOrCloseAfterDelete = (kind: "gen" | "reel", deletedId: string) => {
    const isCurrent =
      (kind === "gen" && open?.id === deletedId) || (kind === "reel" && openReelId === deletedId);
    if (!isCurrent) return;
    const idx = modalEntries.findIndex((e) => e.kind === kind && e.id === deletedId);
    const remaining = modalEntries.filter((e) => !(e.kind === kind && e.id === deletedId));
    if (remaining.length === 0) {
      setOpen(null);
      setOpenReelId(null);
      setCarouselModalOpen(false);
      return;
    }
    const next = remaining[Math.min(Math.max(0, idx), remaining.length - 1)]!;
    if (next.kind === "reel") {
      setOpen(null);
      setCarouselModalOpen(false);
      setOpenReelId(next.id);
    } else {
      markContentItemSeen(next.item.id);
      setOpenReelId(null);
      setOpen(next.item);
      setCarouselModalOpen(false);
    }
  };

  const handleDeleteGen = async (g: GeneratedItem): Promise<boolean> => {
    const res = await deleteGeneratedContent({ data: { id: g.id } }).catch(() => null);
    if (!res?.ok) {
      toast(c.deleteFailedToast, {
        position: "top-right",
        className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
      });
      return false;
    }
    advanceOrCloseAfterDelete("gen", g.id);
    setGenerated((list) => list.filter((x) => x.id !== g.id));
    removeContentItemActivity(g.id);
    toast(c.deletedToast, {
      position: "top-right",
      className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
    });
    return true;
  };

  const handleDeleteReel = async (r: CabinetCalendarItem): Promise<boolean> => {
    if (!onDeleteReel) return false;
    const res = await onDeleteReel(r.id).catch(() => null);
    if (!res?.ok) {
      toast(c.deleteFailedToast, {
        position: "top-right",
        className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
      });
      return false;
    }
    advanceOrCloseAfterDelete("reel", r.id);
    setDeletedReelIds((prev) => new Set(prev).add(r.id));
    toast(c.deletedToast, {
      position: "top-right",
      className: "!bg-[#1A1A1A] !border !border-white/15 !text-white !shadow-xl",
    });
    return true;
  };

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
  const readyVideosForStitch = useMemo(
    () => visibleGen.filter((g) => (g.kind === "video" || g.kind === "avatar") && g.status === "ready" && Boolean(g.url)),
    [visibleGen],
  );

  return (
    <div className="mt-6 flex min-h-[calc(100dvh-7rem)] w-full min-w-0 flex-col max-lg:mt-0" data-testid="my-content">
      <MyContentHeader
        active={showAvatars ? "avatars" : showTemplates ? "templates" : showOverlays ? "overlays" : filter}
        templatesPending={templatesPending}
        activeFilter={filter}
        counts={counts}
        readyCount={counts.all}
        readyOnly={readyOnly}
        readyOnlyCount={readyOnlyCount}
        onOpenStitchSubtitles={readyVideosForStitch.length > 0 ? () => setStitchOpen(true) : undefined}
        onPick={(tab) => {
          if (tab !== "production") setShowAvatars(tab === "avatars");
          if (tab === "production") (onOpenChat ?? onOpenProduction)?.();
          else if (tab === "avatars") {
            setTemplatesPanelOpen(false);
            setShowTemplates(false);
            setShowOverlays(false);
          } else if (tab === "overlays") {
            setShowTemplates(false);
            setShowOverlays(true);
          } else if (tab === "templates") {
            setTemplatesPanelOpen(false);
            setShowOverlays(false);
            setShowTemplates(true);
          } else {
            setShowOverlays(false);
            setShowTemplates(false);
            setFilter(tab);
            if (tab === "hidden") setReadyOnly(false);
          }
        }}
      />

      {showAvatars ? (
        <MyAvatars
          gallery={visibleGen}
          reloadKey={avatarsReload}
          headerAction={<AvatarCreationButton />}
          onUse={(avatar, target) => {
            setTemplatesPanelOpen(true);
            setIncomingAvatar({ seq: Date.now() + Math.random(), avatar, target });
          }}
        />
      ) : showTemplates ? (
        <div
          className={templatesPanelOpen ? "mt-5 min-w-0 pb-8" : "mt-5 min-w-0 pb-6"}
          data-testid="my-content-templates"
        >
          <OneClickVideoTemplatesSection lang={t.locale.startsWith("en") ? "en" : "ru"} />
          <TrendingVideoTemplatesSection
            lang={t.locale.startsWith("en") ? "en" : "ru"}
            onSelectTemplate={(tpl) => {
              const langKey = t.locale.startsWith("en") ? "en" : "ru";
              openTemplatesPanel({
                seq: Date.now() + Math.random(),
                item: {
                  model: tpl.model ?? "seedance-2-fast",
                  prompt: tpl.prompt[langKey],
                  aspect: tpl.aspect,
                  params: {
                    ...(tpl.duration ? { duration: tpl.duration } : {}),
                    ...(typeof tpl.sound === "boolean" ? { sound: tpl.sound } : {}),
                  },
                },
                template: {
                  id: tpl.id,
                  title: tpl.title[langKey],
                  inputSlots: tpl.inputSlots,
                  inputHint: tpl.inputHint?.[langKey],
                },
              });
            }}
          />
          <TrendingImageTemplatesSection
            lang={t.locale.startsWith("en") ? "en" : "ru"}
            onSelectTemplate={(tpl, styleSuffix) => {
              const langKey = t.locale.startsWith("en") ? "en" : "ru";
              const basePrompt = tpl.prompt[langKey];
              const finalPrompt = styleSuffix ? `${basePrompt}, ${styleSuffix}` : basePrompt;
              openTemplatesPanel({
                seq: Date.now() + Math.random(),
                item: {
                  model: tpl.model ?? "nano-banana-2",
                  prompt: finalPrompt,
                  aspect: tpl.aspect,
                  params: {},
                },
                template: {
                  id: tpl.id,
                  title: tpl.title[langKey],
                  inputSlots: tpl.inputSlots,
                  inputHint: tpl.inputHint?.[langKey],
                },
              });
            }}
          />
          <CommunityTemplatesSection
            lang={t.locale.startsWith("en") ? "en" : "ru"}
            admin={admin}
            onPendingChange={setTemplatesPending}
            onRemixCommunity={(tpl) =>
              openTemplatesPanel({
                seq: Date.now() + Math.random(),
                item: {
                  model: tpl.model,
                  prompt: tpl.prompt,
                  aspect: tpl.aspectRatio,
                  params: tpl.durationSec ? { duration: tpl.durationSec } : {},
                },
                remix: { id: tpl.id, title: tpl.title },
              })
            }
          />
        </div>
      ) : showOverlays ? (
        <OverlayLibrary />
      ) : (
        <>
          <div className="mt-4 flex min-w-0 flex-wrap items-center gap-2" data-testid="content-import-row">
            <button
              type="button"
              onClick={() => setCarouselImportOpen(true)}
              data-testid="content-import-carousel"
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-3.5 text-[13.5px] font-semibold text-foreground transition-colors hover:border-foreground/40"
            >
              <Images className="size-3.5 shrink-0" aria-hidden="true" />
              {carouselImportButtonLabel(t.locale)}
            </button>
          </div>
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
                onRequestDeleteReel={onDeleteReel ? (it) => setDeleteTarget({ kind: "reel", item: it }) : undefined}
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

      <CarouselImportDialog
        open={carouselImportOpen}
        locale={t.locale}
        onClose={() => setCarouselImportOpen(false)}
        onImported={() => {
          void listGeneratedContent()
            .then((res) => {
              if (!res.ok) return;
              const filtered = res.items.filter((g) => !isCarouselBackground(g));
              setGenerated(filtered);
              syncGeneratedItems(filtered);
            })
            .catch(() => undefined);
        }}
      />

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

      {open && openDoc && carouselModalOpen && isImportedCarousel(open.params) && (
        <ImportedCarouselViewer
          urls={importedSlideUrls(open.params)}
          title={open.prompt}
          locale={t.locale}
          onClose={() => setCarouselModalOpen(false)}
        />
      )}
      {open && openDoc && carouselModalOpen && !isImportedCarousel(open.params) && (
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
            markContentItemSeen(ent.item.id);
            setOpenReelId(null);
            setOpen(ent.item);
            setCarouselModalOpen(false);
          }
        }}
        onToggleHidden={(it) => void toggleHidden(it)}
        onDeleteGen={handleDeleteGen}
        onDeleteReel={onDeleteReel ? handleDeleteReel : undefined}
        onUseAsRef={useItemAsRef}
        onUsePrompt={(g) => setIncomingPrompt({ seq: Date.now() + Math.random(), item: g })}
        onEditCarousel={() => setCarouselModalOpen(true)}
        onPublishCarousel={(it) => setPublishTarget(it)}
        templateStatus={(it) => publishedTemplates[it.id] ?? null}
        onPublishTemplate={(it) => setPublishTemplateTarget(it)}
        modelLabel={modelLabel}
        resolution={resolution}
        ago={ago}
        statusText={statusText}
        isGenReady={isGenReady}
        isYappingRecording={isYappingRecording}
        downloadProps={downloadProps}
        downloadingId={downloadingId}
        onDownloadGen={handleDownloadGenerated}
        reelCard={reelCard}
        nowMs={nowMs}
        views={views}
        onOpenDay={onOpenDay}
      />

      {deleteTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={c.deleteConfirmTitle}
          data-testid="delete-confirm-dialog"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingItem) setDeleteTarget(null);
          }}
        >
          <div className="w-full max-w-[340px] rounded-2xl border border-white/15 bg-[#161616] p-5 text-white shadow-2xl">
            <h3 className="text-[16px] font-semibold leading-snug text-white">{c.deleteConfirmTitle}</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-white/65">{c.deleteConfirmBody}</p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="delete-confirm-cancel"
                disabled={deletingItem}
                onClick={() => setDeleteTarget(null)}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-transparent px-4 text-[13px] font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50"
              >
                {c.cancel}
              </button>
              <button
                type="button"
                data-testid="delete-confirm-submit"
                disabled={deletingItem}
                onClick={async () => {
                  setDeletingItem(true);
                  try {
                    if (deleteTarget.kind === "gen") await handleDeleteGen(deleteTarget.item);
                    else await handleDeleteReel(deleteTarget.item);
                  } finally {
                    setDeletingItem(false);
                    setDeleteTarget(null);
                  }
                }}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-xl bg-white px-4 text-[13px] font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {c.delete}
              </button>
            </div>
          </div>
        </div>
      ) : null}


      <CommunityTemplatePublishModal
        item={publishTemplateTarget}
        existing={publishTemplateTarget ? (publishedTemplates[publishTemplateTarget.id] ?? null) : null}
        locale={t.locale}
        onClose={() => setPublishTemplateTarget(null)}
        onUpdated={(generationId, status) => {
          setPublishedTemplates((prev) => {
            const next = { ...prev };
            if (status) next[generationId] = status;
            else delete next[generationId];
            return next;
          });
        }}
      />

      <VideoStitchSubtitlesModal
        open={stitchOpen}
        videos={readyVideosForStitch}
        onClose={() => setStitchOpen(false)}
        onCreated={(item) => {
          setGenerated((list) => [item, ...list.filter((x) => x.id !== item.id)]);
          setGeneratedLoaded(true);
          setShowTemplates(false);
          setShowOverlays(false);
          setShowAvatars(false);
          setFilter("videos");
        }}
      />

      <ContentGenerationPanel
        hidden={showOverlays || ((showTemplates || showAvatars) && !templatesPanelOpen)}
        onHide={
          (showTemplates || showAvatars) && templatesPanelOpen ? () => setTemplatesPanelOpen(false) : undefined
        }
        groups={["video", "image"]}
        showBannerLink={false}
        onOpenChat={onOpenChat ?? (() => undefined)}
        galleryImages={galleryImages}
        galleryItems={visibleGen}
        audioRefs={savedAudioRefs}
        incomingRef={incomingRef}
        incomingPrompt={incomingPrompt}
        incomingAvatar={incomingAvatar}
        onCreated={(item) => {
          markContentItemGenerating(item.id);
          setGenerated((list) => [item, ...list.filter((x) => x.id !== item.id)]);
          setGeneratedLoaded(true);
        }}
      />
    </div>
  );
}
