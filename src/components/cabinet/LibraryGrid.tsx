import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarDays, Eye, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { formatSlotDay, formatSlotTime } from "@/lib/calendar-slots";
import { calendarReelChipClass } from "@/lib/calendar-reel-kind";
import {
  LIBRARY_FILTERS,
  OPTIONAL_LIBRARY_FILTERS,
  dayKeyOf,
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
import { YOUTUBE_CUTS_ENABLED } from "@/lib/features";

const PAGE = 24;

function useIsDesktop(): boolean {
  // Сразу правильное значение (а не false до эффекта): иначе на десктопе колонка с панелью роликов
  // появляется кадром позже, и вся сетка «прыгает».
  const [desktop, setDesktop] = useState(
    () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1024px)").matches,
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);
  return desktop;
}

export function LibraryGrid({
  items,
  nowMs,
  views,
  initialFilter = "all",
  onFilter,
  reelCard,
  onOpenDay,
}: {
  items: CabinetCalendarItem[];
  nowMs: number;
  views: ReadonlyMap<string, number>;
  initialFilter?: LibraryFilter;
  onFilter?: (f: LibraryFilter) => void;
  /** Карточка ролика со всеми действиями (без миниатюры, редактор сразу открыт). */
  reelCard: (item: CabinetCalendarItem) => ReactNode;
  onOpenDay: (day: string) => void;
}) {
  const t = useT();
  const l = t.library;
  const desktop = useIsDesktop();
  const [filter, setFilter] = useState<LibraryFilter>(
    !YOUTUBE_CUTS_ENABLED && initialFilter === "cuts" ? "all" : initialFilter,
  );
  const [shown, setShown] = useState(PAGE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    const next = !YOUTUBE_CUTS_ENABLED && initialFilter === "cuts" ? "all" : initialFilter;
    setFilter(next);
  }, [initialFilter]);


  const counts = useMemo(() => libraryCounts(items, nowMs), [items, nowMs]);
  const filters = LIBRARY_FILTERS.filter(
    (f) => (f !== "cuts" || YOUTUBE_CUTS_ENABLED) &&
      (!OPTIONAL_LIBRARY_FILTERS.includes(f) || counts[f] > 0 || f === filter),
  );
  const list = useMemo(
    () =>
      sortLibrary(
        items.filter((it) => matchesLibraryFilter(it, filter, nowMs)),
        nowMs,
      ),
    [items, filter, nowMs],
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
  const selected = items.find((it) => it.id === selectedId) ?? (desktop ? (list[0] ?? null) : null);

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

  const statusOf = (it: CabinetCalendarItem): { text: string; tone: "ok" | "plan" | "bad" } => {
    const s = planStatus(it, nowMs);
    const day = (iso: string) => formatSlotDay(iso, t.locale);
    if (s === "published") {
      const at = publishedAtMs(it);
      return {
        text: Number.isFinite(at)
          ? l.statusPublished(day(new Date(at).toISOString()))
          : l.statusPublishedNoDate,
        tone: "ok",
      };
    }
    if (s === "queued")
      return {
        text: l.statusQueued(
          `${day(it.scheduledFor)}, ${formatSlotTime(it.scheduledFor, t.locale)}`,
        ),
        tone: "plan",
      };
    if (s === "planned")
      return {
        text: l.statusPlanned(
          `${day(it.scheduledFor)}, ${formatSlotTime(it.scheduledFor, t.locale)}`,
        ),
        tone: "plan",
      };
    if (s === "unplanned") return { text: l.unplanned, tone: "plan" };
    if (s === "failed") return { text: l.statusFailed, tone: "bad" };
    return { text: l.statusMissed, tone: "bad" };
  };
  /** Короткий статус на плитке: только день, как «Вышел 8 нояб.». */
  const shortStatus = (it: CabinetCalendarItem): string => {
    const s = planStatus(it, nowMs);
    const day = (iso: string) => formatSlotDay(iso, t.locale).replace(/^[^,]+,\s*/, "");
    if (s === "published") {
      const at = publishedAtMs(it);
      return Number.isFinite(at) ? l.statusPublished(day(new Date(at).toISOString())) : l.statusPublishedNoDate;
    }
    if (s === "queued" || s === "planned") return l.statusPlanned(day(it.scheduledFor));
    if (s === "unplanned") return l.unplanned;
    return s === "failed" ? l.filterFailed : l.statusMissedShort;
  };
  const toneClass = (tone: "ok" | "plan" | "bad") =>
    tone === "ok" ? "text-brand" : tone === "bad" ? "text-destructive" : "text-foreground";
  const fmt = (n: number) => n.toLocaleString(t.locale);

  const pick = (id: string) => {
    setSelectedId(id);
    if (!desktop) setSheetOpen(true);
  };

  const panel = (it: CabinetCalendarItem) => {
    const st = statusOf(it);
    const v = itemViews(it, views);
    const day = dayKeyOf(it.scheduledFor);
    return (
      <div className="flex min-w-0 flex-col gap-3" data-testid="library-panel">
        <div className="mx-auto aspect-[9/16] w-full max-w-[min(300px,30dvh)] overflow-hidden rounded-2xl bg-muted lg:max-w-[min(240px,26dvh)]">
          {it.url ? (
            <ReelPosterPreview
              key={it.id}
              outputId={it.id}
              src={it.url}
              posterUrl={it.posterUrl}
              fit="contain"
              controls
              fallbackTitle={it.hook}
            />
          ) : null}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold leading-none",
                calendarReelChipClass(it.kind),
              )}
            >
              {kindLabel(it)}
            </span>
            {v !== null && (
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted-foreground">
                <Eye className="size-3.5" aria-hidden="true" /> {l.views(fmt(v))}
              </span>
            )}
          </div>
          {it.hook && <h3 className="mt-1.5 text-[15px] font-semibold leading-snug">{it.hook}</h3>}
        </div>
        <div className="rounded-xl bg-muted/50 px-3 py-2">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {l.outLabel}
          </div>
          <div className={cn("mt-0.5 text-[13px] font-semibold", toneClass(st.tone))}>
            {st.text}
          </div>
          {day && (
            <button
              type="button"
              onClick={() => onOpenDay(day)}
              className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[12px] font-semibold text-foreground underline underline-offset-2 hover:text-brand"
            >
              <CalendarDays className="size-3.5" aria-hidden="true" /> {t.chatFlow.openInCalendar}
            </button>
          )}
        </div>
        <div>
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {l.actionsLabel}
          </div>
          {reelCard(it)}
        </div>
      </div>
    );
  };

  // Нет подтверждённых роликов - без плашки и кнопки, раздел остаётся пустым.
  if (items.length === 0) return null;

  return (
    <div className="mt-5 w-full min-w-0">
      <div
        role="tablist"
        aria-label={l.filtersAria}
        className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
              "inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold transition-colors",
              filter === f
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground hover:border-foreground/40",
            )}
          >
            {filterLabel(f)}
            <span
              className={cn(
                "text-[12px]",
                filter === f ? "text-background/70" : "text-muted-foreground",
              )}
            >
              {counts[f]}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          {list.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-[14px] text-muted-foreground">
              {l.filterEmpty}
            </p>
          ) : (
            <div className="min-w-0" data-testid="library-grid" role="region" aria-label={l.groupsAria}>
              {groups.map((group) => (
                <section
                  key={group.dayKey}
                  className="min-w-0 not-first:mt-5"
                  data-testid="library-day-group"
                  data-day-key={group.dayKey}
                >
                  <h2 className="mb-2 min-w-0 truncate text-[13px] font-semibold leading-tight text-foreground">
                    {group.label}
                  </h2>
                  <ul className="grid grid-cols-3 gap-2 sm:gap-2.5 xl:grid-cols-4">
                    {group.items.map((it) => {
                      const st = statusOf(it);
                      const v = itemViews(it, views);
                      const active = selected?.id === it.id && (desktop || sheetOpen);
                      return (
                        <li key={it.id} className="min-w-0">
                          <button
                            type="button"
                            onClick={() => pick(it.id)}
                            aria-pressed={active}
                            className={cn(
                              "flex h-full w-full min-w-0 cursor-pointer flex-col rounded-xl border bg-card p-1 text-left transition-colors sm:rounded-2xl sm:p-1.5",
                              active
                                ? "border-foreground ring-1 ring-foreground"
                                : "border-border hover:border-foreground/40",
                            )}
                          >
                            <span className="relative block aspect-[9/16] w-full overflow-hidden rounded-lg bg-muted sm:rounded-xl">
                              {it.url ? (
                                <ReelPosterPreview
                                  outputId={it.id}
                                  src={it.url}
                                  posterUrl={it.posterUrl}
                                  fit="contain"
                                  controls={false}
                                  fallbackTitle={it.hook}
                                  hoverPlay
                                  className="absolute inset-0 size-full"
                                />
                              ) : it.posterUrl ? (
                                <img
                                  src={it.posterUrl}
                                  alt=""
                                  loading="lazy"
                                  className="absolute inset-0 size-full object-contain"
                                />
                              ) : null}
                              <span
                                className={cn(
                                  "absolute left-1 top-1 inline-flex max-w-[calc(100%-0.5rem)] truncate rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none sm:left-1.5 sm:top-1.5 sm:px-2 sm:text-[10px]",
                                  calendarReelChipClass(it.kind),
                                )}
                              >
                                {kindLabel(it)}
                              </span>
                              <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                <Play className="size-2.5 fill-current" aria-hidden="true" />
                                {v !== null ? fmt(v) : null}
                              </span>
                            </span>
                            <span className="mt-1.5 line-clamp-2 min-h-[2.75em] px-0.5 text-[11px] font-semibold leading-snug sm:text-[12px]">
                              {it.hook || kindLabel(it)}
                            </span>
                            <span
                              className={cn(
                                "mt-0.5 min-h-[1.375em] px-0.5 pb-0.5 text-[10px] font-semibold leading-snug sm:text-[11px]",
                                toneClass(st.tone),
                              )}
                              title={st.text}
                            >
                              {shortStatus(it)}
                            </span>
                          </button>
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
              className="mt-4 rounded-full"
              onClick={() => setShown((n) => n + PAGE)}
            >
              {l.more}
            </Button>
          )}
        </div>

        {desktop && (
          <aside
            className="min-w-0 self-start overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-3 lg:sticky lg:top-4 lg:max-h-[calc(var(--vvh,100dvh)-8rem)]"
            aria-label={l.actionsLabel}
          >
            {selected ? (
              panel(selected)
            ) : (
              <p className="p-2 text-[13px] text-muted-foreground">{l.pickHint}</p>
            )}
          </aside>
        )}
      </div>

      {!desktop && (
        <Sheet open={sheetOpen && Boolean(selected)} onOpenChange={setSheetOpen}>
          <SheetContent
            side="bottom"
            className="max-h-[92dvh] overflow-y-auto rounded-t-3xl px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3"
            aria-describedby={undefined}
          >
            <SheetTitle className="mb-2 pr-8 text-[15px] font-semibold">{l.title}</SheetTitle>
            {selected ? panel(selected) : null}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
