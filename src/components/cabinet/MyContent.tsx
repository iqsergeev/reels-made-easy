import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { CalendarDays, Download, EyeOff, Eye, Film, Image as ImageIcon, ImagePlus, Images, LayoutGrid, X } from "lucide-react";
import type { ContentFilter } from "@/lib/content-models";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { CONTENT_FILTERS, contentModel } from "@/lib/content-models";
import { listGeneratedContent, setGeneratedHidden, type GeneratedItem } from "@/lib/content.functions";
import type { LibraryFilter } from "@/lib/mediaplan";
import { LibraryGrid } from "./LibraryGrid";
import { ContentGenerationPanel } from "./ContentGenerationPanel";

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
  onOpenChat,
  onOpenMediaplan,
}: {
  items: CabinetCalendarItem[];
  nowMs: number;
  views: ReadonlyMap<string, number>;
  initialReelFilter?: LibraryFilter;
  reelCard: (item: CabinetCalendarItem) => ReactNode;
  onOpenDay: (day: string) => void;
  onOpenChat: () => void;
  onOpenMediaplan?: (() => void) | undefined;
}) {
  const t = useT();
  const c = t.myContent;
  const [filter, setFilter] = useState<ContentFilter>(initialReelFilter === "all" ? "all" : "videos");
  const [generated, setGenerated] = useState<GeneratedItem[]>([]);
  const [open, setOpen] = useState<GeneratedItem | null>(null);

  useEffect(() => {
    if (initialReelFilter !== "all") setFilter("videos");
  }, [initialReelFilter]);

  useEffect(() => {
    let alive = true;
    listGeneratedContent()
      .then((res) => {
        if (alive && res.ok) setGenerated(res.items);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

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

  // Телефон: вкладки как в мобильной студии - высота 32, скругление 8, иконка + подпись, активная чуть светлее фона.
  const filterIcon: Record<ContentFilter, typeof LayoutGrid> = { all: LayoutGrid, images: ImageIcon, carousels: Images, videos: Film, hidden: EyeOff };

  const overlayBtn =
    "inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm hover:bg-background disabled:cursor-not-allowed disabled:opacity-50";

  const genCard = (g: GeneratedItem) => (
    <li key={g.id} className="group relative mb-2 break-inside-avoid" data-testid="content-card">
      <button type="button" onClick={() => setOpen(g)} className="block w-full cursor-pointer text-left">
        <span className="relative block w-full overflow-hidden rounded-xl bg-muted" style={{ aspectRatio: ratio(g.aspect) }}>
          {g.url ? (
            g.kind === "image" ? <img src={g.url} alt="" className="size-full object-cover" /> : <video src={g.url} muted playsInline preload="metadata" className="size-full object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center p-3 text-center text-[12px] font-semibold text-muted-foreground" data-testid="content-card-status">
              {statusText(g)}
            </span>
          )}
        </span>
        <span className="mt-1 block truncate px-0.5 text-[12px] text-muted-foreground">
          {[contentModel(g.model).name, resolution(g), typeLabel(g)].filter(Boolean).join(" · ")}
        </span>
      </button>
      <span className="absolute right-1.5 top-1.5 flex gap-1 opacity-100 transition-opacity lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100">
        <button type="button" className={overlayBtn} aria-label={g.hidden ? c.unhide : c.hide} title={g.hidden ? c.unhide : c.hide} onClick={() => void toggleHidden(g)}>
          {g.hidden ? <Eye className="size-4" aria-hidden="true" /> : <EyeOff className="size-4" aria-hidden="true" />}
        </button>
        <a
          className={cn(overlayBtn, !g.url && "pointer-events-none opacity-50")}
          aria-label={c.download}
          title={c.download}
          href={g.url ?? undefined}
          download
          aria-disabled={!g.url}
        >
          <Download className="size-4" aria-hidden="true" />
        </a>
        <button type="button" className={overlayBtn} aria-label={c.useAsRef} title={c.useAsRef} onClick={useAsRef}>
          <ImagePlus className="size-4" aria-hidden="true" />
        </button>
      </span>
    </li>
  );

  return (
    <div className="flex min-h-[calc(100%+max(2rem,env(safe-area-inset-bottom)))] w-full min-w-0 flex-col" data-testid="my-content">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-[32px] leading-tight max-lg:text-[22px]">{c.title}</h1>
        {onOpenMediaplan && (
          <button
            type="button"
            onClick={onOpenMediaplan}
            className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold hover:border-foreground/40"
            data-testid="library-open-mediaplan"
          >
            <CalendarDays className="size-4" aria-hidden="true" /> {t.library.openMediaplan}
          </button>
        )}
      </div>
      <div
        role="tablist"
        aria-label={c.filtersAria}
        className="-mx-1 mt-4 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] max-lg:mt-3 max-lg:gap-2"
        data-testid="content-filters"
      >
        {CONTENT_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold transition-colors",
              "max-lg:h-8 max-lg:min-h-8 max-lg:gap-1 max-lg:rounded-[8px] max-lg:border-transparent max-lg:px-2 max-lg:font-normal",
              filter === f ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:border-foreground/40",
              filter === f ? "max-lg:bg-white/10 max-lg:text-foreground" : "max-lg:bg-transparent max-lg:text-muted-foreground",
            )}
          >
            {(() => {
              const Icon = filterIcon[f];
              return <Icon className="hidden size-4 shrink-0 max-lg:block" aria-hidden="true" />;
            })()}
            {c.filters[f]}
            {counts[f] > 0 ? <span className={cn("text-[12px]", filter === f ? "text-background/70" : "text-muted-foreground")}>{counts[f]}</span> : null}
          </button>
        ))}
      </div>

      {filter === "all" || filter === "videos" ? (
        <>
          {entries.length > 0 && (
            <ul className="mt-4 columns-2 gap-2 sm:columns-3 xl:columns-4" data-testid="content-grid">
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
          <p className="mt-6 max-w-[560px] rounded-2xl border border-border bg-card p-5 text-[14px] text-muted-foreground" data-testid="content-empty">
            {c.emptyHidden}
          </p>
        ) : null
      ) : (
        <ul className="mt-4 columns-2 gap-2 sm:columns-3 xl:columns-4" data-testid="content-grid">
          {entries.map((e) => (e.type === "gen" ? genCard(e.item) : null))}
        </ul>
      )}

      <ContentGenerationPanel
        onCreated={(item) => setGenerated((list) => [item, ...list])}
        onOpenChat={onOpenChat}
        galleryImages={visibleGen}
      />

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="h-[100dvh] max-h-[100dvh] w-full max-w-full overflow-y-auto rounded-none p-0 sm:rounded-none [&>button:last-child]:hidden" data-testid="content-detail">
          {open && (
            <div className="grid min-h-full grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)]">
              <div className="order-2 flex min-w-0 flex-col gap-4 border-border p-5 lg:order-1 lg:border-r">
                <DialogTitle className="text-[14px] font-normal text-muted-foreground">
                  <span title={new Date(open.createdAt).toLocaleString(t.locale)}>{ago(open.createdAt)}</span>
                </DialogTitle>
                <div>
                  <div className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">{c.prompt}</div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-[14px]">{open.prompt}</p>
                </div>
                <span className="inline-flex w-fit rounded-full border border-border px-3 py-1 text-[13px] font-semibold">{contentModel(open.model).name}</span>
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
                  <button type="button" onClick={useAsRef} className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-[14px] font-semibold text-background">
                    <ImagePlus className="size-4" aria-hidden="true" /> {c.useAsRef}
                  </button>
                  <a
                    href={open.url ?? undefined}
                    download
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
