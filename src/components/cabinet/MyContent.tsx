import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Download, EyeOff, Eye, Film, Image as ImageIcon, ImagePlus, Images, UserRound, X } from "lucide-react";
import type { ContentFilter } from "@/lib/content-models";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { contentModel } from "@/lib/content-models";
import { withDownloadName } from "@/lib/saved-video";
import { YAPPING_RECORDING_MODEL } from "@/lib/yapping-recording";
import { listGeneratedContent, setGeneratedHidden, updateCarousel, type GeneratedItem } from "@/lib/content.functions";
import type { LibraryFilter } from "@/lib/mediaplan";
import { LibraryGrid } from "./LibraryGrid";
import { HoverVideoThumb } from "./hover-video";
import { ReadyReelPreview } from "./ReadyReelPreview";
import { readGeneratedCache, writeGeneratedCache } from "@/lib/generated-cache";
import { MyContentHeader } from "./MyContentTabs";
import { isCarouselBackground, parseDoc, type CarouselDoc } from "@/lib/carousel";

import { CarouselThumb, CarouselViewer, SlideEditDialog, runExport, useCarouselBackgrounds } from "./CarouselParts";

/** Соотношение сторон карточки в сетке: "4:5" -> 4/5. */
function ratio(aspect: string | null | undefined): string {
  const m = /^(\d+):(\d+)$/.exec(aspect ?? "");
  return m ? `${m[1]} / ${m[2]}` : "9 / 16";
}

type Entry = { type: "gen"; at: number; item: GeneratedItem };

/**
 * «Мой контент» (1.367, вместо «Библиотеки»): вкладки Все / Картинки / Карусели / Видео / Скрытые,
 * сетка-«кладка» генераций, панель генерации внизу. Во «Все» и «Видео» под генерациями - подтверждённые
 * ролики прежней сеткой со всеми действиями (публикация, описание, фильтры по плану).
 */
export function MyContent({
  items,
  nowMs,
  views,
  initialReelFilter = "all",
  reelCard,
  onOpenDay,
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
  // Прошлый список из памяти вкладки (переход «Производство» ↔ «Готовый контент»): без него всё грузилось заново и прыгало.
  const [generated, setGenerated] = useState<GeneratedItem[]>(() => readGeneratedCache()?.filter((g) => !isCarouselBackground(g)) ?? []);
  // Список генераций уже загружен: до этого пустую заглушку не показываем, чтобы она не мигала.
  const [generatedLoaded, setGeneratedLoaded] = useState(() => readGeneratedCache() !== null);
  const [open, setOpen] = useState<GeneratedItem | null>(null);
  const [editSlide, setEditSlide] = useState<number | null>(null);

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

  const visibleGen = useMemo(() => generated.filter((g) => !g.hidden), [generated]);
  const counts: Record<ContentFilter, number> = {
    all: visibleGen.length + items.length,
    images: visibleGen.filter((g) => g.kind === "image").length,
    carousels: visibleGen.filter((g) => g.kind === "carousel").length,
    videos: visibleGen.filter((g) => g.kind === "video" || g.kind === "avatar").length + items.length,
    hidden: generated.length - visibleGen.length,
  };

  const entries = useMemo<Entry[]>(() => {
    const gen = (filter === "hidden" ? generated.filter((g) => g.hidden) : visibleGen).filter((g) =>
      filter === "images" ? g.kind === "image" : filter === "carousels" ? g.kind === "carousel" : filter === "videos" ? g.kind === "video" || g.kind === "avatar" : true,
    );
    const list: Entry[] = gen.map((g) => ({ type: "gen", at: Date.parse(g.createdAt) || 0, item: g }));
    return list.sort((a, b) => b.at - a.at);
  }, [filter, generated, visibleGen, items]);

  const isYappingRecording = (g: GeneratedItem) => g.kind === "video" && g.model === YAPPING_RECORDING_MODEL;
  const modelLabel = (g: GeneratedItem) => isYappingRecording(g) ? c.yappingRecording : contentModel(g.model).name;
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
    if (open?.id === g.id) setOpen(null);
    const res = await setGeneratedHidden({ data: { id: g.id, hidden } }).catch(() => ({ ok: false as const }));
    if (!res.ok) {
      setGenerated((list) => list.map((x) => (x.id === g.id ? { ...x, hidden: g.hidden } : x)));
      toast.error(c.error);
    }
  };

  const useAsRef = () => toast(c.soon);


  const rowBtn =
    "inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border text-foreground hover:border-foreground/40 disabled:cursor-not-allowed disabled:opacity-50";

  const dateText = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleString(t.locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  };
  const KindIcon = (g: GeneratedItem) => (g.kind === "image" ? ImageIcon : g.kind === "carousel" ? Images : g.kind === "avatar" ? UserRound : Film);
  const statusBadge = (g: GeneratedItem, className?: string) => {
    const ready = Boolean(g.url) && g.status !== "failed";
    return (
      <span
        className={cn(
          "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
          g.status === "failed"
            ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200"
            : ready
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
          className,
        )}
        data-testid="content-card-status"
      >
        {ready ? c.statusReady : statusText(g)}
      </span>
    );
  };

  // Готовый контент списком (1.438, вариант 1): превью, вид, описание, дата, статус, «Скачать» и «Скрыть».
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
  const genCard = (g: GeneratedItem) => {
    const Icon = KindIcon(g);
    const cdoc = carouselOf(g);
    if (cdoc)
      return (
        <li key={g.id} className="flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-card p-2 lg:gap-3 lg:p-2.5" data-testid="content-card">
          <button type="button" onClick={() => setOpen(g)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left" data-testid="content-card-carousel">
            <span className="relative block w-12 shrink-0 overflow-hidden rounded-lg bg-muted lg:w-[58px]">
              <CarouselThumb id={g.id} doc={cdoc} />
            </span>
            <span className="block min-w-0 flex-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold">
                <Icon className="size-3" aria-hidden="true" />
                {typeLabel(g)}
              </span>
              <span className="mt-1 block truncate text-[14px] font-semibold">{cdoc.slides[0]?.title || g.prompt}</span>
              <span className="mt-0.5 block truncate text-[12px] text-muted-foreground">{[dateText(g.createdAt), cdoc.slides.length + " слайдов", "4:5"].join(" · ")}</span>
            </span>
          </button>
          <button type="button" className={rowBtn} aria-label="Скачать архив" title="Скачать архив" onClick={() => (cdoc.format === "ai" ? setOpen(g) : void runExport("archive", cdoc))}>
            <Download className="size-4" aria-hidden="true" />
          </button>
          <button type="button" className={rowBtn} aria-label={g.hidden ? c.unhide : c.hide} title={g.hidden ? c.unhide : c.hide} onClick={() => void toggleHidden(g)}>
            {g.hidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
          </button>
        </li>
      );
    return (
      <li key={g.id} className="flex min-w-0 items-center gap-2 rounded-2xl border border-border bg-card p-2 lg:gap-3 lg:p-2.5" data-testid="content-card">
        <button type="button" onClick={() => setOpen(g)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
          <span className="relative block h-16 w-12 shrink-0 overflow-hidden rounded-lg bg-muted lg:h-[72px] lg:w-[54px]">
            {g.url ? (
              g.kind === "image" ? <img src={g.url} alt="" className="size-full object-cover" />
                : isYappingRecording(g) ? <ReadyReelPreview src={g.url} controls={false} fit="contain" />
                : <HoverVideoThumb src={g.url} />
            ) : (
              <Icon className="absolute left-1/2 top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            )}
          </span>
          <span className="block min-w-0 flex-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold">
              <Icon className="size-3" aria-hidden="true" />
              {typeLabel(g)}
            </span>
            <span className="mt-1 block truncate text-[14px] font-semibold">{g.prompt || modelLabel(g)}</span>
            <span className="mt-0.5 flex min-w-0 items-center gap-2 text-[12px] text-muted-foreground">
              <span className="truncate">{[dateText(g.createdAt), isYappingRecording(g) ? "" : modelLabel(g), resolution(g)].filter(Boolean).join(" · ")}</span>
              {statusBadge(g, "lg:hidden")}
            </span>
          </span>
        </button>
        {statusBadge(g, "max-lg:hidden")}
        <a
          className={cn(rowBtn, !g.url && "pointer-events-none opacity-50")}
          aria-label={c.download}
          title={c.download}
          {...downloadProps(g)}
          aria-disabled={!g.url}
        >
          <Download className="size-4" aria-hidden="true" />
        </a>
        <button type="button" className={rowBtn} aria-label={g.hidden ? c.unhide : c.hide} title={g.hidden ? c.unhide : c.hide} onClick={() => void toggleHidden(g)}>
          {g.hidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
        </button>
      </li>
    );
  };

  return (
    <div className="flex min-h-[calc(100%+max(2rem,env(safe-area-inset-bottom)))] w-full min-w-0 flex-col" data-testid="my-content">
      <MyContentHeader
        active={filter}
        activeFilter={filter}
        counts={counts}
        onOpenMediaplan={onOpenMediaplan}
        onPick={(next) => {
          if (next === "production") onOpenProduction?.();
          else setFilter(next);
        }}
      />

      {filter === "all" && generatedLoaded && generated.length === 0 && items.length === 0 && (
        <div
          className="mt-6 flex max-w-[560px] flex-col items-start gap-4 rounded-2xl border border-border bg-card p-5"
          data-testid="content-ready-empty"
        >
          <p className="text-[14px] text-muted-foreground">{c.readyEmpty}</p>
          {onOpenProduction && (
            <button
              type="button"
              onClick={onOpenProduction}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-full bg-foreground px-5 text-[14px] font-semibold text-background transition-colors hover:bg-foreground/90"
              data-testid="content-ready-empty-action"
            >
              {c.readyEmptyAction}
            </button>
          )}
        </div>
      )}

      {!generatedLoaded && (
        // Пока грузится список генераций, на месте списков - заглушка той же формы: ничего не «прыгает»,
        // когда карточки появляются (раньше ролики ниже съезжали, когда сверху вставлялись генерации).
        <div className="mt-4 w-full min-w-0" aria-hidden="true" data-testid="content-grid-skeleton">
          {items.length > 0 && filter !== "images" && filter !== "carousels" && filter !== "hidden" ? (
            <>
              <div className="mb-4 h-10 w-40 animate-pulse rounded-full bg-muted" />
              <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
                <ul className="grid min-w-0 grid-cols-3 gap-2 sm:gap-2.5 xl:grid-cols-4">
                  {Array.from({ length: Math.min(items.length, 6) }, (_, i) => (
                    <li key={i} className="aspect-[9/16] w-full animate-pulse rounded-xl bg-muted sm:rounded-2xl" />
                  ))}
                </ul>
                <div className="hidden h-72 rounded-2xl border border-border bg-card lg:block" />
              </div>
            </>
          ) : (
            <ul className="flex flex-col gap-2">
              {[0, 1].map((i) => (
                <li key={i} className="flex h-[82px] min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-2 lg:h-[94px] lg:p-2.5">
                  <span className="block h-16 w-12 shrink-0 animate-pulse rounded-lg bg-muted lg:h-[72px] lg:w-[54px]" />
                  <span className="flex min-w-0 flex-1 flex-col gap-2">
                    <span className="block h-4 w-16 animate-pulse rounded-full bg-muted" />
                    <span className="block h-4 w-2/3 animate-pulse rounded bg-muted" />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {!generatedLoaded ? null : filter === "all" || filter === "videos" ? (
        <>
          {entries.length > 0 && (
            <ul className="mt-4 flex flex-col gap-2" data-testid="content-grid">
              {entries.map((e) => (e.type === "gen" ? genCard(e.item) : null))}
            </ul>
          )}
          <LibraryGrid
            items={items}
            nowMs={nowMs}
            views={views}
            initialFilter={initialReelFilter}
            reelCard={reelCard}
            onOpenDay={onOpenDay}
          />
        </>
      ) : entries.length === 0 ? (
        // Пустые «Картинки» и «Карусели» - без плашки «Тут пока пусто...»; в «Скрытых» остаётся «Скрытого контента нет.».
        filter === "hidden" ? (
          generatedLoaded && <p className="mt-6 max-w-[560px] rounded-2xl border border-border bg-card p-5 text-[14px] text-muted-foreground" data-testid="content-empty">
            {c.emptyHidden}
          </p>
        ) : null
      ) : (
        <ul className="mt-4 flex flex-col gap-2" data-testid="content-grid">
          {entries.map((e) => (e.type === "gen" ? genCard(e.item) : null))}
        </ul>
      )}

      {open && carouselOf(open) && (
        <>
          <CarouselViewer
            doc={carouselOf(open)!}
            bgState={openBg}
            createdText={ago(open.createdAt)}
            hidden={open.hidden}
            onClose={() => setOpen(null)}
            onEdit={(i) => setEditSlide(i)}
            onHide={() => void toggleHidden(open)}
          />
          <SlideEditDialog
            doc={carouselOf(open)!}
            index={editSlide}
            bgs={openBg.bgs}
            onClose={() => setEditSlide(null)}
            onSave={(slide, i) => {
              const d = carouselOf(open)!;
              return saveCarouselDoc(open, { ...d, slides: d.slides.map((x, k) => (k === i ? slide : x)) });
            }}
          />
        </>
      )}
      <Dialog open={open !== null && !carouselOf(open)} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="h-[100dvh] max-h-[100dvh] w-full max-w-full overflow-y-auto rounded-none p-0 sm:rounded-none [&>button:last-child]:hidden" data-testid="content-detail">
          {open && (
            <div className="grid min-h-full grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)]">
              <div className="order-2 flex min-w-0 flex-col gap-4 border-border p-5 lg:order-1 lg:border-r">
                <DialogTitle className="text-[14px] font-normal text-muted-foreground">
                  <span title={new Date(open.createdAt).toLocaleString(t.locale)}>{ago(open.createdAt)}</span>
                </DialogTitle>
                {!isYappingRecording(open) && (
                  <div>
                    <div className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{c.prompt}</div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-[14px]">{open.prompt}</p>
                  </div>
                )}
                <span className="inline-flex w-fit rounded-full border border-border px-3 py-1 text-[13px] font-semibold">{modelLabel(open)}</span>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[13px]">
                  {resolution(open) ? (<><dt className="text-muted-foreground">{c.quality}</dt><dd>{resolution(open)}</dd></>) : null}
                  {open.aspect ? (<><dt className="text-muted-foreground">{c.aspect}</dt><dd>{open.aspect}</dd></>) : null}
                  {typeof open.params["duration"] === "number" ? (<><dt className="text-muted-foreground">{c.duration}</dt><dd>{c.seconds(open.params["duration"] as number)}</dd></>) : null}
                </dl>
                <div className="flex flex-wrap gap-1.5">
                  {[c.overlayText, c.edit, ...(open.kind === "video" ? [c.extend] : [])].map((label) => (
                    <button key={label} type="button" disabled className="inline-flex h-9 cursor-not-allowed items-center gap-1.5 rounded-full border border-border px-3 text-[13px] font-semibold text-muted-foreground">
                      {label}
                      <span className="rounded-full bg-muted px-1.5 text-[11px]">{c.soon}</span>
                    </button>
                  ))}
                </div>
                <div className="flex flex-col gap-1.5">
                  {!isYappingRecording(open) && (
                    <button type="button" onClick={useAsRef} className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-[14px] font-semibold text-background">
                      <ImagePlus className="size-4" aria-hidden="true" /> {c.useAsRef}
                    </button>
                  )}
                  <a
                    {...downloadProps(open)}
                    aria-disabled={!open.url}
                    className={cn("inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold", !open.url && "pointer-events-none opacity-50")}
                  >
                    <Download className="size-4" aria-hidden="true" /> {c.download}
                  </a>
                  <button type="button" onClick={() => void toggleHidden(open)} className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold">
                    <EyeOff className="size-4" aria-hidden="true" /> {open.hidden ? c.unhide : c.hide}
                  </button>
                </div>
              </div>
              <div className="relative order-1 flex min-h-[50dvh] min-w-0 items-center justify-center bg-muted p-4 lg:order-2">
                <button type="button" onClick={() => setOpen(null)} aria-label={c.close} className="absolute right-3 top-3 inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-background shadow">
                  <X className="size-5" aria-hidden="true" />
                </button>
                {open.url ? (
                  open.kind === "image" ? (
                    <img src={open.url} alt="" className="max-h-[85dvh] max-w-full rounded-xl object-contain" />
                  ) : (
                    <video src={open.url} controls playsInline className="max-h-[85dvh] max-w-full rounded-xl" />
                  )
                ) : (
                  <div className="flex w-full max-w-[360px] items-center justify-center rounded-xl bg-background/60 p-6 text-center text-[14px] font-semibold text-muted-foreground" style={{ aspectRatio: ratio(open.aspect) }}>
                    {statusText(open)}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
