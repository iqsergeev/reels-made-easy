import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Download, Eye, Loader2, Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { downloadContentFile } from "@/lib/content-download-client";
import { calendarDeleteBlock } from "@/lib/calendar-reel-delete";
import { readableReelName } from "@/lib/saved-video";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { formatSlotDay, formatSlotTime } from "@/lib/calendar-slots";
import {
  LIBRARY_FILTERS,
  OPTIONAL_LIBRARY_FILTERS,
  itemViews,
  libraryCounts,
  matchesLibraryFilter,
  planStatus,
  publishedAtMs,
  sortLibrary,
  type LibraryFilter,
} from "@/lib/mediaplan";
import { groupLibraryByCreatedDay } from "@/lib/library-groups";
import { ReelPosterPreview } from "./ReelPosterPreview";
type StatusTone = "ready" | "published" | "failed" | "draft";
import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";

const PAGE = 24;

export function isReelReadyToPublish(it: CabinetCalendarItem, nowMs: number): boolean {
  const s = planStatus(it, nowMs);
  return s === "planned" || s === "unplanned" || s === "queued";
}

export function LibraryGrid({
  items,
  nowMs,
  views,
  initialFilter = "all",
  onFilter,
  planAction,
  onSelectReel,
  onRequestDeleteReel,
  activeReelId = null,
  readyOnly = false,
  hideFilters = false,
}: {
  items: CabinetCalendarItem[];
  nowMs: number;
  views: ReadonlyMap<string, number>;
  initialFilter?: LibraryFilter;
  onFilter?: (f: LibraryFilter) => void;
  /** Кнопка «В медиаплан» / «В плане · дата» под плиткой ролика. */
  planAction?: ((item: CabinetCalendarItem) => ReactNode) | undefined;
  /** Открыть выбранный ролик в общем центрированном поп-апе «Моего контента». */
  onSelectReel?: ((item: CabinetCalendarItem) => void) | undefined;
  onRequestDeleteReel?: ((item: CabinetCalendarItem) => void) | undefined;
  activeReelId?: string | null;
  /** Показать только готовые к выходу ролики (в плане, в очереди или ещё не в плане). */
  readyOnly?: boolean;
  /** Скрыть внутреннюю строку фильтров (если фильтрация вынесена наверх). */
  hideFilters?: boolean;
}) {
  const t = useT();
  const l = t.library;
  const [filter, setFilter] = useState<LibraryFilter>(
    !YOUTUBE_CUTS_ENABLED && initialFilter === "cuts" ? "all" : initialFilter,
  );
  const [shown, setShown] = useState(PAGE);


  useEffect(() => {
    const next = !YOUTUBE_CUTS_ENABLED && initialFilter === "cuts" ? "all" : initialFilter;
    setFilter(next);
  }, [initialFilter]);

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const counts = useMemo(() => libraryCounts(items, nowMs), [items, nowMs]);
  const filters = LIBRARY_FILTERS.filter(
    (f) =>
      f !== "unplanned" &&
      (f !== "cuts" || YOUTUBE_CUTS_ENABLED) &&
      (!OPTIONAL_LIBRARY_FILTERS.includes(f) || counts[f] > 0 || f === filter),
  );
  const list = useMemo(
    () =>
      sortLibrary(
        items.filter(
          (it) =>
            matchesLibraryFilter(it, filter, nowMs) &&
            (!readyOnly || isReelReadyToPublish(it, nowMs)),
        ),
        nowMs,
      ),
    [items, filter, nowMs, readyOnly],
  );
  const visible = useMemo(() => list.slice(0, shown), [list, shown]);
  const groups = useMemo(
    () =>
      groupLibraryByCreatedDay(visible, {
        nowMs,
        locale: t.locale,
        todayLabel: l.groupToday,
        yesterdayLabel: l.groupYesterday,
      }),
    [visible, nowMs, t.locale, l.groupToday, l.groupYesterday],
  );

  const filterLabel = (f: LibraryFilter) =>
    f === "all"
      ? l.filterAll
      : f === "planned"
        ? l.filterPlanned
        : f === "unplanned"
          ? l.filterUnplanned
          : f === "published"
            ? l.filterPublished
            : f === "failed"
              ? l.filterFailed
              : f === "reach"
                ? l.filterReach
                : l.filterCuts;

  const kindLabel = (it: CabinetCalendarItem) =>
    it.kind === "reach"
      ? t.calendar.typeReach
      : it.kind === "expert"
        ? t.calendar.typeExpert
        : it.kind === "cuts"
          ? t.calendar.typeCuts
          : it.style === "scenario"
            ? t.calendar.typeScenario
            : t.calendar.typeRegular;

  const statusOf = (it: CabinetCalendarItem): { text: string; tone: StatusTone } => {
    const s = planStatus(it, nowMs);
    const day = (iso: string) => formatSlotDay(iso, t.locale);
    if (s === "published") {
      const at = publishedAtMs(it);
      return {
        text: Number.isFinite(at)
          ? l.statusPublished(day(new Date(at).toISOString()))
          : l.statusPublishedNoDate,
        tone: "published",
      };
    }
    if (s === "queued")
      return {
        text: l.statusQueued(
          `${day(it.scheduledFor)}, ${formatSlotTime(it.scheduledFor, t.locale)}`,
        ),
        tone: "ready",
      };
    if (s === "planned")
      return {
        text: l.statusPlanned(
          `${day(it.scheduledFor)}, ${formatSlotTime(it.scheduledFor, t.locale)}`,
        ),
        tone: "ready",
      };
    if (s === "unplanned") return { text: l.unplanned, tone: "draft" };
    if (s === "failed") return { text: l.statusFailed, tone: "failed" };
    return { text: l.statusMissed, tone: "failed" };
  };

  /** Короткий статус на плитке: только день, как «Вышел 8 нояб.». */
  const shortStatus = (it: CabinetCalendarItem): string | null => {
    const s = planStatus(it, nowMs);
    const day = (iso: string) => formatSlotDay(iso, t.locale).replace(/^[^,]+,\s*/, "");
    if (s === "published") {
      const at = publishedAtMs(it);
      return Number.isFinite(at)
        ? l.statusPublished(day(new Date(at).toISOString()))
        : l.statusPublishedNoDate;
    }
    if (s === "queued" || s === "planned") return l.statusPlanned(day(it.scheduledFor));
    if (s === "unplanned") return null;
    return s === "failed" ? l.filterFailed : l.statusMissedShort;
  };

  const dotClass = (tone: StatusTone) =>
    tone === "ready" || tone === "published"
      ? "bg-white"
      : tone === "failed"
        ? "bg-white/30"
        : "bg-neutral-400";

  const fmt = (n: number) => n.toLocaleString(t.locale);

  // Нет подтверждённых роликов - без плашки и кнопки, раздел остаётся пустым.
  if (items.length === 0) return null;

  return (
    <div className="mt-5 w-full min-w-0">
      {!hideFilters && (
        <div
          role="tablist"
          aria-label={l.filtersAria}
          className="-mx-1 mb-4 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          data-testid="library-filters"
        >
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => {
                setFilter(f);
                setShown(PAGE);
                onFilter?.(f);
              }}
              className={cn(
                "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors",
                filter === f
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card text-foreground hover:border-foreground/40",
              )}
            >
              {filterLabel(f)}
              <span
                className={cn(
                  "text-[12px] font-medium",
                  filter === f ? "text-background/70" : "text-muted-foreground",
                )}
              >
                {counts[f]}
              </span>
            </button>
          ))}
        </div>
      )}

      {list.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-[14px] text-muted-foreground">
          {l.filterEmpty}
        </p>
      ) : (
        <div className="min-w-0" data-testid="library-grid" role="region" aria-label={l.groupsAria}>
          {groups.map((group) => (
            <section
              key={group.dayKey}
              className="min-w-0 not-first:mt-6"
              data-testid="library-day-group"
              data-day-key={group.dayKey}
            >
              <h2 className="mb-2.5 min-w-0 truncate text-[13px] font-semibold leading-tight text-muted-foreground">
                {group.label}
              </h2>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:gap-x-4 sm:gap-y-5 lg:grid-cols-4">
                {group.items.map((it) => {
                  const st = statusOf(it);
                  const v = itemViews(it, views);
                  const active = activeReelId === it.id;
                  const short = shortStatus(it);
                  return (
                    <li key={it.id} className="group/card relative min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectReel?.(it)}
                        aria-pressed={active}
                        className="group block w-full min-w-0 cursor-pointer text-left focus-visible:outline-none"
                      >
                        <span
                          className={cn(
                            "relative block aspect-[9/16] w-full overflow-hidden rounded-[14px] border bg-muted transition-colors",
                            active
                              ? "border-foreground ring-2 ring-foreground/25"
                              : "border-border group-hover:border-foreground/40",
                          )}
                        >
                          {it.url ? (
                            <ReelPosterPreview
                              outputId={it.id}
                              src={it.url}
                              posterUrl={it.posterUrl}
                              fit="cover"
                              controls={false}
                              fallbackTitle={it.hook}
                              hoverPlay
                              className="absolute inset-0 size-full transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          ) : it.posterUrl ? (
                            <img
                              src={it.posterUrl}
                              alt=""
                              loading="lazy"
                              className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                          ) : null}

                          <span className="absolute left-2 top-2 inline-flex h-6 max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full bg-black/65 px-2.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                            <Play className="size-3 shrink-0 fill-current" aria-hidden="true" />
                            <span className="truncate">{kindLabel(it)}</span>
                          </span>

                          {short ? (
                            <span
                              className="absolute bottom-2 left-2 inline-flex h-6 max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full bg-black/65 px-2.5 text-[11px] font-semibold text-white backdrop-blur-sm"
                              title={st.text}
                            >
                              <span className={cn("size-1.5 shrink-0 rounded-full", dotClass(st.tone))} aria-hidden="true" />
                              <span className="truncate" title={st.text}>{short}</span>
                            </span>
                          ) : null}
                        </span>

                        <span className="block px-0.5 pt-2">
                          <span className="block truncate text-[14px] font-semibold leading-snug text-foreground">
                            {it.hook || kindLabel(it)}
                          </span>
                          <span className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-muted-foreground">
                            <span className="truncate">{group.label}</span>
                            {v !== null ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex shrink-0 items-center gap-1">
                                  <Eye className="size-3" aria-hidden="true" />
                                  {fmt(v)}
                                </span>
                              </>
                            ) : null}
                          </span>
                        </span>
                      </button>
                      {(it.downloadUrl || it.url || (onRequestDeleteReel && !calendarDeleteBlock(it.publishStatus))) ? (
                        <div
                          data-testid="reel-card-actions"
                          className="absolute right-2 top-2 z-10 flex items-center gap-1 opacity-100 transition-opacity lg:opacity-0 lg:group-hover/card:opacity-100 lg:focus-within:opacity-100"
                        >
                          {(it.downloadUrl || it.url) ? (
                            <a
                              aria-label={t.myContent.download}
                              aria-busy={downloadingId === it.id}
                              title={t.myContent.download}
                              data-testid="reel-card-download"
                              href={resolveBrowserStorageUrl(it.downloadUrl || it.url)}
                              download={readableReelName(it.hook)}
                              rel="noopener"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                e.preventDefault();
                                if (downloadingId === it.id) return;
                                const href = resolveBrowserStorageUrl(it.downloadUrl || it.url);
                                const filename = readableReelName(it.hook);
                                setDownloadingId(it.id);
                                void downloadContentFile({ url: href, filename })
                                  .then((res) => {
                                    if (!res.ok) toast.error(t.myContent.downloadError);
                                  })
                                  .finally(() => setDownloadingId((cur) => (cur === it.id ? null : cur)));
                              }}
                              className={cn(
                                "inline-flex size-7 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85",
                                downloadingId === it.id && "pointer-events-none opacity-75",
                              )}
                            >
                              {downloadingId === it.id ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Download className="size-3.5" aria-hidden="true" />
                              )}
                            </a>
                          ) : null}
                          {onRequestDeleteReel && !calendarDeleteBlock(it.publishStatus) ? (
                            <button
                              type="button"
                              aria-label={t.myContent.delete}
                              title={t.myContent.delete}
                              data-testid="reel-card-delete"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRequestDeleteReel(it);
                              }}
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-sm transition-colors hover:bg-black/85"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                      {planAction?.(it)}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {list.length > shown && (
        <Button
          variant="outline"
          className="mt-5 rounded-full"
          onClick={() => setShown((n) => n + PAGE)}
        >
          {l.more}
        </Button>
      )}


    </div>
  );
}
