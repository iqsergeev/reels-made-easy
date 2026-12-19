import { useMemo, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { formatSlotDay, formatSlotTime, shiftMoscowDateKey } from "@/lib/calendar-slots";
import {
  PLAN_PLATFORMS,
  countAllByDay,
  countByDay,
  countForTab,
  countdownParts,
  dayKeyOf,
  feedOrder,
  isInPlan,
  itemPlatforms,
  itemViews,
  lastOut,
  matchesTab,
  nextOut,
  planByDay,
  planStatus,
  weekDays,
  weekStartKey,
  type PlanPlatform,
  type PlanTab,
} from "@/lib/mediaplan";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { AutopilotHoldNote, type AutopilotHold } from "./AutopilotHoldNote";

const DAY_PAGE = 4;
const PLATFORM_LABEL: Record<PlanPlatform, string> = { instagram: "Instagram", tiktok: "TikTok" };

/** Подпись дня в Москве: «пт, 27 нояб.». */
function dayLabel(dayKey: string, locale: string): string {
  return formatSlotDay(`${dayKey}T12:00:00+03:00`, locale);
}

/** «ПН 23.11» для шапки сетки. */
function gridDayLabel(dayKey: string, locale: string): { wd: string; date: string } {
  const d = new Date(`${dayKey}T12:00:00+03:00`);
  const wd = d
    .toLocaleDateString(locale, { weekday: "short", timeZone: "Europe/Moscow" })
    .replace(".", "");
  const [, m, day] = dayKey.split("-");
  return { wd: wd.toUpperCase(), date: `${day}.${m}` };
}


/** Подчёркивает «Статистике» / «Статистики» в подписи карточки «Вышло». */
function withStatsMark(text: string, marks: readonly string[]) {
  for (const mark of marks) {
    const i = text.indexOf(mark);
    if (i >= 0) {
      return (
        <>
          {text.slice(0, i)}
          <span className="underline underline-offset-2">{mark}</span>
          {text.slice(i + mark.length)}
        </>
      );
    }
  }
  return text;
}

export function MediaPlan({
  items,
  nowMs,
  today,
  connected,
  handles,
  views,
  slotsText,
  reelCard,
  onOpenDay,
  onOpenStats,
  onCreate,
  autopilotHold = null,
}: {
  items: CabinetCalendarItem[];
  nowMs: number;
  /** Сегодня по Москве, YYYY-MM-DD. */
  today: string;
  /** Подключённые Instagram и TikTok: туда уйдут ролики, которые ещё не отправлялись. */
  connected: PlanPlatform[];
  /** Ник для превью ленты по площадке. */
  handles: Partial<Record<PlanPlatform, string>>;
  /** Просмотры из кэша «Статистики»; пусто - цифр нет. */
  views: ReadonlyMap<string, number>;
  slotsText: string;
  /** Карточка ролика со всеми действиями (описание, публикация, удаление, время). */
  reelCard: (item: CabinetCalendarItem) => ReactNode;
  onOpenDay: (day: string) => void;
  /** Карточка «Вышло» открывает «Статистику». Без него карточка не кликабельна. */
  onOpenStats?: () => void;
  onCreate: () => void;
  /** Автопилот выключен (off) или закрыт (locked): ролики с датой сами не выйдут, пока его не включат. */
  autopilotHold?: AutopilotHold | null;
}) {
  const t = useT();
  const m = t.mediaplan;
  const [tab, setTab] = useState<PlanTab>("all");
  const [weekStart, setWeekStart] = useState(() => weekStartKey(today));
  const [daysShown, setDaysShown] = useState(DAY_PAGE);

  const tabItems = useMemo(
    () => items.filter((it) => matchesTab(it, tab, connected)),
    [items, tab, connected],
  );
  const planCount = (pl: PlanTab) =>
    countForTab(items, connected, pl, (it) => isInPlan(it, nowMs));

  const next = nextOut(tabItems, nowMs);
  const last = lastOut(tabItems, nowMs);
  const inPlan = tabItems.filter((it) => isInPlan(it, nowMs));
  const published = tabItems.filter((it) => planStatus(it, nowMs) === "published");
  const viewsList = published
    .map((it) => itemViews(it, views))
    .filter((v): v is number => v !== null);
  const viewsTotal = viewsList.length ? viewsList.reduce((a, b) => a + b, 0) : null;
  const fmt = (n: number) => n.toLocaleString(t.locale);

  const days = weekDays(weekStart);
  const rows: { id: string; label: string; counts: number[] }[] = [
    { id: "all", label: m.rowAll, counts: countAllByDay(items, days, connected) },
    ...PLAN_PLATFORMS.map((pl) => ({
      id: pl,
      label: PLATFORM_LABEL[pl],
      counts: countByDay(items, days, (it) => itemPlatforms(it, connected).includes(pl)),
    })),
  ];

  const byDay = planByDay(tabItems, nowMs);
  const feed = feedOrder(tabItems, nowMs, 12);
  const feedHandle =
    tab === "all" ? (handles.instagram ?? handles.tiktok ?? "") : (handles[tab] ?? "");

  const relativeDay = (key: string) =>
    key === today ? m.listToday : key === shiftMoscowDateKey(today, 1) ? m.listTomorrow : null;

  const nextDay = next ? dayKeyOf(next.scheduledFor) : null;
  const nextRel =
    nextDay === today
      ? m.nextToday
      : nextDay === shiftMoscowDateKey(today, 1)
        ? m.nextTomorrow
        : null;
  const nextWhen = next
    ? `${nextRel ? `${nextRel}, ` : ""}${formatSlotDay(next.scheduledFor, t.locale)}, ${formatSlotTime(next.scheduledFor, t.locale)} ${m.msk}`
    : null;
  const countdown = next ? countdownParts(Date.parse(next.scheduledFor) - nowMs) : null;

  const label = "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";

  return (
    <div className="mt-5 w-full min-w-0" data-testid="mediaplan">
      <div
        role="tablist"
        aria-label={m.tabsAria}
        className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
        data-testid="mediaplan-tabs"
      >
        {(["all", ...PLAN_PLATFORMS] as PlanTab[]).map((pl) => (
          <button
            key={pl}
            type="button"
            role="tab"
            aria-selected={tab === pl}
            onClick={() => {
              setTab(pl);
              setDaysShown(DAY_PAGE);
            }}
            className={cn(
              "inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 text-[14px] font-semibold transition-colors",
              tab === pl
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground hover:border-foreground/40",
            )}
          >
            {pl === "all" ? m.tabAll : PLATFORM_LABEL[pl]}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                tab === pl ? "bg-background/15 text-background" : "bg-muted text-muted-foreground",
              )}
            >
              {planCount(pl)}
              <span className="hidden sm:inline"> {m.tabPlanned}</span>
            </span>
          </button>
        ))}
      </div>

      {items.length === 0 && (
        <div
          className="mt-4 rounded-2xl border border-border bg-card p-5"
          data-testid="mediaplan-empty"
        >
          <h2 className="text-[18px] font-semibold">{m.emptyTitle}</h2>
          <p className="mt-1 max-w-[560px] text-[14px] text-muted-foreground">{m.emptyText}</p>
          <Button
            variant="hero"
            size="lg"
            className={`mt-4 sm:w-auto ${cabinetCtaClass}`}
            onClick={onCreate}
          >
            {t.calendar.emptyAction}
          </Button>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="mediaplan-cards">
        <div
          className={cn(
            "col-span-2 min-w-0 rounded-2xl border p-4 sm:col-span-1",
            next
              ? "border-foreground bg-card shadow-[0_1px_0_0_hsl(var(--foreground)/0.06)]"
              : "border-border bg-card",
          )}
          data-testid="mediaplan-next"
        >
          <div className={label}>{m.nextTitle}</div>
          {next ? (
            <button
              type="button"
              className="mt-1.5 block w-full min-w-0 cursor-pointer text-left"
              onClick={() => onOpenDay(nextDay ?? today)}
            >
              <div className="text-[17px] font-semibold leading-snug">{nextWhen}</div>
              {autopilotHold && planStatus(next, nowMs) === "planned" && (
                <AutopilotHoldNote hold={autopilotHold} className="mt-1.5" />
              )}
              {next.hook && (
                <p className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{next.hook}</p>
              )}
              {countdown && (
                <p className="mt-2 text-[12px] font-semibold text-foreground">
                  {m.inTime(countdown.days, countdown.hours, countdown.minutes)}
                </p>
              )}
            </button>
          ) : (
            <p className="mt-1.5 text-[15px] font-semibold text-muted-foreground">{m.nextNone}</p>
          )}
        </div>
        <div
          className="min-w-0 rounded-2xl border border-border bg-card p-4"
          data-testid="mediaplan-planned"
        >
          <div className={label}>{m.planTitle}</div>
          <div className="mt-1.5 text-[17px] font-semibold">
            {m.planCount(countForTab(inPlan, connected, tab))}
          </div>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {last
              ? m.planLast(
                  `${formatSlotDay(last.scheduledFor, t.locale)}, ${formatSlotTime(last.scheduledFor, t.locale)} ${m.msk}`,
                )
              : m.planEmpty}
          </p>
        </div>
        {onOpenStats ? (
          <button
            type="button"
            data-testid="mediaplan-published"
            aria-label={m.outOpen}
            onClick={onOpenStats}
            className="min-w-0 cursor-pointer rounded-2xl border border-border bg-card p-4 text-left transition-colors hover:border-foreground/40 active:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex items-center gap-1">
              <div className={label}>{m.outTitle}</div>
              <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </div>
            <div className="mt-1.5 text-[17px] font-semibold">
              {m.planCount(countForTab(published, connected, tab))}
            </div>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {published.length === 0
                ? m.outNone
                : withStatsMark(
                    viewsTotal !== null ? m.outViews(fmt(viewsTotal)) : m.outNoViews,
                    m.outStatsMarks,
                  )}
            </p>
          </button>
        ) : (
          <div
            className="min-w-0 rounded-2xl border border-border bg-card p-4"
            data-testid="mediaplan-published"
          >
            <div className={label}>{m.outTitle}</div>
            <div className="mt-1.5 text-[17px] font-semibold">
              {m.planCount(countForTab(published, connected, tab))}
            </div>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {published.length === 0
                ? m.outNone
                : viewsTotal !== null
                  ? m.outViews(fmt(viewsTotal))
                  : m.outNoViews}
            </p>
          </div>
        )}
      </div>

      <section className="mt-6 min-w-0" aria-label={m.weekTitle} data-testid="mediaplan-week">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[17px] font-semibold">{m.weekTitle}</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-full px-3"
              aria-label={m.weekPrev}
              onClick={() => setWeekStart((w) => shiftMoscowDateKey(w, -7))}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span
              className="min-w-[120px] text-center text-[13px] font-medium text-muted-foreground"
              data-testid="mediaplan-week-range"
            >
              {m.weekRange(dayLabel(days[0]!, t.locale), dayLabel(days[6]!, t.locale))}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-full px-3"
              disabled={weekStart === weekStartKey(today)}
              onClick={() => setWeekStart(weekStartKey(today))}
            >
              {m.weekToday}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-full px-3"
              aria-label={m.weekNext}
              onClick={() => setWeekStart((w) => shiftMoscowDateKey(w, 7))}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-border bg-card p-2 [scrollbar-width:thin]">
          <table className="w-full min-w-[330px] table-fixed border-separate border-spacing-[3px] sm:border-spacing-1">
            <thead>
              <tr>
                <th className="w-[62px] sm:w-[96px]" aria-hidden="true" />
                {days.map((d) => {
                  const { wd, date } = gridDayLabel(d, t.locale);
                  const isToday = d === today;
                  return (
                    <th
                      key={d}
                      scope="col"
                      className={cn(
                        "rounded-lg px-0 py-1 text-[10px] font-semibold leading-tight tracking-wide sm:py-1.5 sm:text-[11px]",
                        isToday ? "bg-foreground text-background" : "text-muted-foreground",
                      )}
                      aria-current={isToday ? "date" : undefined}
                    >
                      <span className="block sm:inline">{wd}</span>{" "}
                      <span className="block sm:inline">{date}</span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  className={cn(
                    tab !== "all" && row.id !== "all" && row.id !== tab && "opacity-45",
                  )}
                >
                  <th scope="row" className="pr-1 text-left text-[11px] font-semibold leading-tight sm:text-[12px]">
                    {row.label}
                  </th>
                  {row.counts.map((n, i) => {
                    const d = days[i]!;
                    return (
                      <td key={d} className="p-0">
                        <button
                          type="button"
                          onClick={() => onOpenDay(d)}
                          aria-label={m.cellLabel(dayLabel(d, t.locale), n)}
                          className={cn(
                            "flex h-9 w-full cursor-pointer items-center justify-center rounded-lg text-[13px] transition-colors sm:h-10",
                            n
                              ? "border border-border bg-background font-semibold text-foreground hover:border-foreground/50"
                              : "bg-muted/50 text-muted-foreground/60 hover:bg-muted",
                            d === today && "ring-1 ring-foreground/40",
                          )}
                        >
                          {n || "-"}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[12px] text-muted-foreground">{slotsText}</p>
      </section>

      <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0" aria-label={m.listTitle} data-testid="mediaplan-list">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="text-[17px] font-semibold">{m.listTitle}</h2>
            {byDay.length > 0 && (
              <span className="min-w-0 max-w-full basis-full break-words text-[12px] text-muted-foreground sm:basis-auto">{m.listHint}</span>
            )}
          </div>
          {byDay.length === 0 ? (
            <p className="mt-3 rounded-2xl border border-dashed border-border px-4 py-5 text-[14px] text-muted-foreground">
              {m.listEmpty}
            </p>
          ) : (
            <div className="mt-2 flex min-w-0 max-w-full flex-col">
              {byDay.slice(0, daysShown).map((day) => {
                const rel = relativeDay(day.date);
                return (
                  <div key={day.date} className="mt-3 min-w-0 max-w-full">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <button
                        type="button"
                        onClick={() => onOpenDay(day.date)}
                        className="shrink-0 cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground"
                        aria-label={`${m.openDay}: ${dayLabel(day.date, t.locale)}`}
                      >
                        {rel ? `${rel}, ` : ""}
                        {dayLabel(day.date, t.locale)}
                      </button>
                      {autopilotHold && day.items.some((it) => planStatus(it, nowMs) === "planned") && (
                        <AutopilotHoldNote hold={autopilotHold} />
                      )}
                      <span className="h-px min-w-4 flex-1 bg-border" aria-hidden="true" />
                    </div>
                    <div className="mt-2 flex min-w-0 max-w-full flex-col gap-2">
                      {day.items.map((it) => reelCard(it))}
                    </div>
                  </div>
                );
              })}
              {byDay.length > daysShown && (
                <Button
                  variant="outline"
                  className="mt-4 self-start rounded-full"
                  onClick={() => setDaysShown((n) => n + DAY_PAGE)}
                >
                  {m.listMore(byDay.slice(daysShown).reduce((a, d) => a + d.items.length, 0))}
                </Button>
              )}
            </div>
          )}
        </section>

        <section
          className="min-w-0 lg:sticky lg:top-4 lg:self-start"
          aria-label={m.feedTitle}
          data-testid="mediaplan-feed"
        >
          <h2 className="text-[17px] font-semibold">{m.feedTitle}</h2>
          <div className="mx-auto mt-3 w-full max-w-[340px] rounded-[2rem] border border-border bg-card p-2.5 shadow-sm">
            <div className="flex items-center gap-2.5 px-2 pb-2.5 pt-1.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-[14px] font-bold uppercase text-muted-foreground">
                {(feedHandle || m.feedNoHandle).slice(0, 1)}
              </span>
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold">
                  {feedHandle ? feedHandle.replace(/^@?/, "") : m.feedNoHandle}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">{m.feedLead}</div>
              </div>
            </div>
            {feed.length === 0 ? (
              <div className="grid grid-cols-3 gap-0.5 overflow-hidden rounded-2xl">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="aspect-[3/4] bg-muted/60" />
                ))}
                <p className="col-span-3 px-2 py-3 text-center text-[12px] text-muted-foreground">
                  {m.feedEmpty}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-0.5 overflow-hidden rounded-2xl">
                {feed.map((it) => {
                  const planned = isInPlan(it, nowMs);
                  return (
                    <div key={it.id} className="relative aspect-[3/4] overflow-hidden bg-muted">
                      {it.url ? (
                        <ReelPosterPreview
                          outputId={it.id}
                          src={it.url}
                          posterUrl={it.posterUrl}
                          controls={false}
                          fallbackTitle={it.hook}
                          className="absolute inset-0 size-full object-cover"
                        />
                      ) : it.posterUrl ? (
                        <img
                          src={resolveBrowserStorageUrl(it.posterUrl)}
                          alt=""
                          loading="lazy"
                          className="absolute inset-0 size-full object-cover"
                        />
                      ) : null}
                      <Play
                        className="absolute right-1 top-1 size-3 fill-white text-white drop-shadow"
                        aria-hidden="true"
                      />
                      <span
                        className={cn(
                          "absolute bottom-1 left-1 rounded px-1 py-0.5 text-[9px] font-bold leading-none",
                          planned ? "bg-background/90 text-foreground" : "bg-black/60 text-white",
                        )}
                      >
                        {formatSlotDay(it.scheduledFor, t.locale).replace(/^[^,]+,\s*/, "")}
                        {planned ? ` · ${m.feedPlanned}` : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
