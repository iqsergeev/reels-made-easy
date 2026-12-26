import { useMemo, useRef, useState, type DragEvent, type ReactNode, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight, GripVertical, Pencil, Play, Plus } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { MediaplanCalendarItem } from "@/lib/mediaplan-generated-item";
import { GeneratedPreview } from "./MediaplanGenerated";
import { generatedKindIcon } from "./GeneratedPlanCard";
import { formatSlotDay, formatSlotTime, shiftMoscowDateKey, type SlotTimes } from "@/lib/calendar-slots";
import {
  PLAN_PLATFORMS,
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
  type PlanStatus,
  type PlanTab,
} from "@/lib/mediaplan";
import { resolveBrowserStorageUrl } from "@/integrations/supabase/browser-url";
import { ReelPosterPreview } from "./ReelPosterPreview";
import { AutopilotHoldNote, type AutopilotHold } from "./AutopilotHoldNote";

const DAY_PAGE = 4;
const PLATFORM_LABEL: Record<PlanPlatform, string> = { instagram: "Instagram", tiktok: "TikTok" };
const PLATFORM_SHORT: Record<PlanPlatform, string> = { instagram: "IG", tiktok: "TT" };

export type MediaPlanView = "week" | "grid" | "platforms";

/** Подпись дня в Москве: «пт, 27 нояб.». */
function dayLabel(dayKey: string, locale: string): string {
  return formatSlotDay(`${dayKey}T12:00:00+03:00`, locale);
}

/** «Пн» и «14» для шапки колонки недели. */
function columnDayParts(dayKey: string, locale: string): { wd: string; dayNum: string } {
  const d = new Date(`${dayKey}T12:00:00+03:00`);
  const rawWd = d
    .toLocaleDateString(locale, { timeZone: "Europe/Moscow", weekday: "short" })
    .replace(/\.$/, "");
  const wd = rawWd.charAt(0).toUpperCase() + rawWd.slice(1);
  const dayNum = d.toLocaleDateString(locale, { timeZone: "Europe/Moscow", day: "numeric" });
  return { wd, dayNum };
}

/** Короткая дата «14 дек» для шапки диапазона недели. */
function shortDate(dayKey: string, locale: string): string {
  return new Date(`${dayKey}T12:00:00+03:00`)
    .toLocaleDateString(locale, { timeZone: "Europe/Moscow", day: "numeric", month: "short" })
    .replace(/\.$/, "");
}

function withStatsMark(text: string, marks: readonly string[]): ReactNode {
  for (const mark of marks) {
    const i = text.indexOf(mark);
    if (i < 0) continue;
    return (
      <>
        {text.slice(0, i)}
        <span className="font-medium text-foreground underline decoration-foreground/35 underline-offset-4 group-hover:decoration-foreground">
          {mark}
        </span>
        {text.slice(i + mark.length)}
      </>
    );
  }
  return text;
}

function PlatformBadges({ platforms }: { platforms: readonly PlanPlatform[] }) {
  if (!platforms.length) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {platforms.map((pl) => (
        <span
          key={pl}
          className="inline-flex h-[18px] min-w-[22px] items-center justify-center rounded-[5px] border border-border bg-[var(--pill)] px-1 text-[9px] font-bold leading-none text-foreground"
          title={PLATFORM_LABEL[pl]}
        >
          {PLATFORM_SHORT[pl]}
        </span>
      ))}
    </span>
  );
}

function StatusPill({
  status,
  labels,
}: {
  status: PlanStatus;
  labels: { published: string; planned: string; draft: string; failed: string };
}) {
  if (status === "published") {
    return (
      <span className="inline-flex w-fit items-center rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[10px] font-semibold text-foreground">
        {labels.published}
      </span>
    );
  }
  if (status === "planned" || status === "queued") {
    return (
      <span className="inline-flex w-fit items-center rounded-full bg-foreground px-2 py-0.5 text-[10px] font-semibold text-background">
        {labels.planned}
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex w-fit items-center rounded-full border border-destructive/40 bg-destructive/15 px-2 py-0.5 text-[10px] font-semibold text-destructive">
        {labels.failed}
      </span>
    );
  }
  return (
    <span className="inline-flex w-fit items-center rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
      {labels.draft}
    </span>
  );
}

function ReelThumb916({
  item,
  className,
  compact,
}: {
  item: MediaplanCalendarItem;
  className?: string;
  compact?: boolean;
}) {
  const t = useT();
  if (item.generated) {
    const Icon = generatedKindIcon(item.generated.kind);
    return (
      <div className={cn("relative aspect-[9/16] overflow-hidden rounded-xl border border-border bg-black", className)}>
        <GeneratedPreview
          item={item.generated}
          Icon={Icon}
          locale={t.locale}
          compact={compact ?? false}
        />
      </div>
    );
  }
  return (
    <div className={cn("relative aspect-[9/16] overflow-hidden rounded-xl border border-border bg-black", className)}>
      {item.coverUrl ? (
        <>
          <img
            src={resolveBrowserStorageUrl(item.coverUrl)}
            alt={t.calendar.coverBadge}
            loading="lazy"
            className="absolute inset-0 size-full object-contain"
          />
          <span className="pointer-events-none absolute left-1.5 top-1.5 z-[3] inline-flex items-center rounded-full border border-white/15 bg-black/80 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-white">
            {t.calendar.coverBadge}
          </span>
        </>
      ) : item.url ? (
        <ReelPosterPreview
          outputId={item.id}
          src={item.url}
          posterUrl={item.posterUrl}
          controls={false}
          fit="contain"
          fallbackTitle={item.hook}
          className="absolute inset-0 size-full"
        />
      ) : item.posterUrl ? (
        <img
          src={resolveBrowserStorageUrl(item.posterUrl)}
          alt=""
          loading="lazy"
          className="absolute inset-0 size-full object-contain"
        />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1 bg-muted/80 p-2 text-center">
          <Play className="size-4 text-muted-foreground/70" aria-hidden="true" />
          <span className="line-clamp-2 text-[10px] leading-tight text-muted-foreground">
            {item.hook || "9:16"}
          </span>
        </div>
      )}
    </div>
  );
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
  autopilotHold,
  onMoveReel,
  slots,
}: {
  items: MediaplanCalendarItem[];
  nowMs: number;
  today: string;
  connected: readonly PlanPlatform[];
  handles: Partial<Record<PlanPlatform, string>>;
  views: ReadonlyMap<string, number> | null;
  slotsText: string;
  reelCard: (item: MediaplanCalendarItem) => ReactNode;
  onOpenDay: (dayKey: string) => void;
  onOpenStats?: () => void;
  onCreate: () => void;
  autopilotHold?: AutopilotHold | null;
  onMoveReel?: (id: string, targetDayKey: string) => Promise<{ ok: true } | { ok: false; error?: string }>;
  /** Времена публикации по Москве - для свободных слотов в мобильном расписании. */
  slots?: SlotTimes;
}) {
  const t = useT();
  const m = t.mediaplan;
  const [tab, setTab] = useState<PlanTab>("all");
  const [view, setView] = useState<MediaPlanView>("week");
  const [weekStart, setWeekStart] = useState(() => weekStartKey(today));
  const [mobileDay, setMobileDay] = useState<string>(today);
  const [mobileMode, setMobileMode] = useState<"days" | "list">("days");
  const [daysShown, setDaysShown] = useState(DAY_PAGE);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropDay, setDropDay] = useState<string | null>(null);
  const [moveNotice, setMoveNotice] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const visible = useMemo(
    () => items.filter((it) => matchesTab(it, tab, connected)),
    [items, tab, connected],
  );
  const planned = useMemo(() => visible.filter((it) => isInPlan(it, nowMs)), [visible, nowMs]);
  const published = useMemo(
    () => visible.filter((it) => planStatus(it, nowMs) === "published"),
    [visible, nowMs],
  );
  const next = useMemo(() => nextOut(visible, nowMs), [visible, nowMs]);
  const last = useMemo(() => lastOut(visible, nowMs), [visible, nowMs]);
  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  const byDay = useMemo(() => planByDay(visible, nowMs), [visible, nowMs]);
  const feed = useMemo(() => feedOrder(visible, nowMs, 9), [visible, nowMs]);

  const itemsByDayMap = useMemo(() => {
    const map = new Map<string, MediaplanCalendarItem[]>();
    for (const d of days) map.set(d, []);
    for (const it of visible) {
      const k = dayKeyOf(it.scheduledFor);
      if (!k || !map.has(k)) continue;
      map.get(k)!.push(it);
    }
    for (const list of map.values()) {
      list.sort((a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor));
    }
    return map;
  }, [visible, days]);

  const activeMobileDay = days.includes(mobileDay) ? mobileDay : days.includes(today) ? today : days[0]!;
  const mobileItems = itemsByDayMap.get(activeMobileDay) ?? [];

  function stepMobileDay(delta: -1 | 1) {
    const nextDay = shiftMoscowDateKey(activeMobileDay, delta);
    setMobileDay(nextDay);
    const nextWeekStart = weekStartKey(nextDay);
    if (nextWeekStart !== weekStart) setWeekStart(nextWeekStart);
  }

  function onMobileTouchStart(e: TouchEvent<HTMLElement>) {
    const pt = e.touches[0];
    if (!pt) return;
    touchStartRef.current = { x: pt.clientX, y: pt.clientY };
  }

  function onMobileTouchEnd(e: TouchEvent<HTMLElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const pt = e.changedTouches[0];
    if (!start || !pt) return;
    const dx = pt.clientX - start.x;
    const dy = pt.clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      stepMobileDay(dx < 0 ? 1 : -1);
    }
  }

  const viewsTotal = useMemo(() => {
    if (!views || published.length === 0) return null;
    let total = 0;
    let found = 0;
    for (const it of published) {
      const v = itemViews(it, views);
      if (v !== null) {
        total += v;
        found += 1;
      }
    }
    return found > 0 ? total : null;
  }, [published, views]);

  const tomorrow = shiftMoscowDateKey(today, 1);
  const relativeDay = (key: string) =>
    key === today ? m.listToday : key === tomorrow ? m.listTomorrow : null;

  const fmt = (n: number) => n.toLocaleString(t.locale);

  const tabs: { id: PlanTab; label: string; count: number }[] = [
    { id: "all", label: m.tabAll, count: countForTab(items, connected, "all", (it) => isInPlan(it, nowMs)) },
    ...PLAN_PLATFORMS.map((pl) => ({
      id: pl as PlanTab,
      label: PLATFORM_LABEL[pl],
      count: countForTab(items, connected, pl, (it) => isInPlan(it, nowMs)),
    })),
  ];

  const statusLabels = {
    published: m.statusPublished,
    planned: m.statusPlanned,
    draft: m.statusDraft,
    failed: m.statusFailed,
  };

  const canMoveItem = (it: MediaplanCalendarItem) => {
    if (!onMoveReel) return false;
    const st = planStatus(it, nowMs);
    if (st === "published") return false;
    // Ролик в отложенной публикации тоже можно перенести: сервер переставит отложенный пост.
    if (st === "queued") {
      const pubs = it.publications ?? [];
      return !pubs.some((p) => p.status === "publishing" || p.status === "published");
    }
    return true;
  };

  async function handleMove(id: string, targetDayKey: string) {
    if (!onMoveReel) return;
    const item = items.find((it) => it.id === id);
    if (!item) return;
    const currentDay = dayKeyOf(item.scheduledFor);
    if (currentDay === targetDayKey) return;
    setMovingId(id);
    setMoveNotice(null);
    try {
      const res = await onMoveReel(id, targetDayKey);
      if (!res.ok) {
        setMoveNotice(res.error === "locked" ? m.moveLocked : m.moveError);
      }
    } catch {
      setMoveNotice(m.moveError);
    } finally {
      setMovingId(null);
    }
  }

  function onCardDragStart(e: DragEvent<HTMLElement>, id: string) {
    setDragId(id);
    setMoveNotice(null);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", id);
  }

  function onDayDragOver(e: DragEvent<HTMLElement>, targetDay: string) {
    if (!dragId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dropDay !== targetDay) setDropDay(targetDay);
  }

  function onDayDrop(e: DragEvent<HTMLElement>, targetDay: string) {
    e.preventDefault();
    const id = dragId || e.dataTransfer.getData("text/plain");
    setDragId(null);
    setDropDay(null);
    if (id) void handleMove(id, targetDay);
  }

  const nextParts = next ? countdownParts(Date.parse(next.scheduledFor) - nowMs) : null;
  const nextDayKey = next ? dayKeyOf(next.scheduledFor) : null;
  const nextRel = nextDayKey ? relativeDay(nextDayKey) : null;
  const nextWhen =
    next && nextDayKey
      ? `${nextRel ? `${nextRel}, ` : ""}${dayLabel(nextDayKey, t.locale)}, ${formatSlotTime(next.scheduledFor, t.locale)} ${m.msk}`
      : null;

  const lastDayKey = last ? dayKeyOf(last.scheduledFor) : null;
  const feedHandle = tab === "all" ? handles.instagram ?? handles.tiktok : handles[tab];

  const cardLabel = "text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground";
  const weekRangeText = m.weekRange(shortDate(days[0]!, t.locale), shortDate(days[6]!, t.locale));

  const renderMobileDayStrip = () => (
    <div className="grid grid-cols-7 gap-1">
      {days.map((d) => {
        const { wd, dayNum } = columnDayParts(d, t.locale);
        const active = d === activeMobileDay;
        const count = (itemsByDayMap.get(d) ?? []).length;
        return (
          <button
            key={d}
            type="button"
            onClick={() => setMobileDay(d)}
            aria-pressed={active}
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center rounded-xl border py-1.5 text-center transition-colors",
              active
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-muted-foreground hover:bg-muted/60",
            )}
          >
            <span className="text-[10px] font-medium leading-none">{wd}</span>
            <span
              className={cn(
                "mt-1 text-[13px] font-bold leading-none",
                active ? "text-background" : "text-foreground",
              )}
            >
              {dayNum}
            </span>
            <span
              className={cn(
                "mt-1 size-1.5 rounded-full",
                count > 0 ? (active ? "bg-background" : "bg-foreground/70") : "bg-transparent",
              )}
              aria-hidden="true"
            />
          </button>
        );
      })}
    </div>
  );

  /** Тип выхода для компактной мобильной карточки. */
  const mobileKindLabel = (it: MediaplanCalendarItem): string => {
    const g = it.generated;
    if (g) {
      if (g.kind === "carousel") return m.kindCarousel;
      if (g.kind === "image") return m.kindImage;
      if (g.kind === "avatar") return m.kindAvatar;
      return m.kindVideo;
    }
    return m.kindReel;
  };

  const longDayLabel = (dayKey: string): string => {
    const text = new Date(`${dayKey}T12:00:00+03:00`).toLocaleDateString(t.locale, {
      timeZone: "Europe/Moscow",
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    return text.charAt(0).toUpperCase() + text.slice(1);
  };

  /** Компактная карточка выхода на телефоне: превью, время, тип, статус, площадки и 2 строки текста. */
  const renderMobileReelCard = (it: MediaplanCalendarItem, dayKey: string) => {
    const st = planStatus(it, nowMs);
    const platforms = itemPlatforms(it, connected);
    const movable = canMoveItem(it);
    const isCarousel = it.generated?.kind === "carousel";
    const scenario = !it.generated && it.style === "scenario";
    const open = () => onOpenDay(dayKey);
    return (
      <div
        key={it.id}
        className="flex min-w-0 max-w-full cursor-pointer gap-3 rounded-[20px] border border-border bg-card p-3"
        data-testid="mediaplan-mobile-card"
        onClick={open}
      >
        <div
          className={cn("shrink-0", isCarousel ? "w-[96px]" : "w-[70px]")}
          onClick={(e) => {
            if (isCarousel) e.stopPropagation();
          }}
        >
          <div className="relative">
            <ReelThumb916
              item={it}
              className={cn("w-full rounded-[14px]", isCarousel && "aspect-[4/5]")}
            />
            {!isCarousel && (it.url || it.posterUrl || it.generated) && (
              <span
                className="pointer-events-none absolute left-1/2 top-1/2 z-[3] flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-black"
                aria-hidden="true"
              >
                <Play className="size-3 fill-current" />
              </span>
            )}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="mr-0.5 text-[18px] font-semibold tabular-nums leading-none">
              {formatSlotTime(it.scheduledFor, t.locale)}
            </span>
            <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium leading-none text-foreground">
              {mobileKindLabel(it)}
            </span>
            <span className="ml-auto shrink-0">
              <StatusPill status={st} labels={statusLabels} />
            </span>
          </div>
          {(platforms.length > 0 || scenario) && (
            <div className="mt-2 flex min-w-0 items-center gap-1.5 overflow-hidden text-[12px] text-muted-foreground">
              {platforms.map((pl, i) => {
                const handle = handles[pl];
                return (
                  <span key={pl} className="inline-flex min-w-0 items-center gap-1">
                    {i > 0 && <span className="text-muted-foreground/60">·</span>}
                    <span className="inline-flex h-[18px] shrink-0 items-center rounded-[6px] border border-border bg-[var(--pill)] px-1 text-[9px] font-bold leading-none text-foreground">
                      {PLATFORM_SHORT[pl]}
                    </span>
                    {handle && platforms.length === 1 && (
                      <span className="truncate">@{handle.replace(/^@/, "")}</span>
                    )}
                  </span>
                );
              })}
              {scenario && (
                <span className="inline-flex min-w-0 items-center gap-1 truncate">
                  {platforms.length > 0 && <span className="text-muted-foreground/60">·</span>}
                  <span className="truncate">{t.calendar.typeScenario}</span>
                </span>
              )}
            </div>
          )}
          <p className="mt-1.5 line-clamp-2 break-words text-[13.5px] leading-snug text-foreground">
            {it.hook || it.caption || t.calendar.typeRegular}
          </p>
          <div className="mt-auto flex min-w-0 items-center justify-between gap-1.5 pt-2">
            {movable ? (
              <span className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  disabled={movingId === it.id}
                  onClick={() => void handleMove(it.id, shiftMoscowDateKey(dayKey, -1))}
                  className="inline-flex h-7 cursor-pointer items-center rounded-full border border-border bg-background px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  {m.movePrevDay}
                </button>
                <button
                  type="button"
                  disabled={movingId === it.id}
                  onClick={() => void handleMove(it.id, shiftMoscowDateKey(dayKey, 1))}
                  className="inline-flex h-7 cursor-pointer items-center rounded-full border border-border bg-background px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  {m.moveNextDay}
                </button>
              </span>
            ) : (
              <span className="truncate text-[12px] text-muted-foreground">{m.tapToOpen}</span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                open();
              }}
              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
            >
              <Pencil className="size-3" aria-hidden="true" />
              {m.editCard}
            </button>
          </div>
        </div>
      </div>
    );
  };

  /** Свободные слоты выбранного дня (сегодня - только будущие). */
  const mobileFreeSlots = (() => {
    if (!slots?.length || activeMobileDay < today) return [] as string[];
    const taken = new Set(
      mobileItems.map((it) => formatSlotTime(it.scheduledFor, "ru-RU")),
    );
    return slots.filter((time) => {
      if (taken.has(time)) return false;
      if (activeMobileDay === today) {
        return Date.parse(`${activeMobileDay}T${time}:00+03:00`) > nowMs;
      }
      return true;
    });
  })();

  const renderMobileFreeSlot = (time: string) => (
    <div
      key={`slot-${time}`}
      className="flex min-w-0 items-center gap-2.5 rounded-[20px] border border-dashed border-foreground/20 px-3 py-2.5"
      data-testid="mediaplan-mobile-free-slot"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-dashed border-foreground/20 text-muted-foreground">
        <Plus className="size-4" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col text-[14px] font-semibold leading-tight">
        <span>{time}</span>
        <span className="text-[12px] font-medium text-muted-foreground">{m.freeSlot}</span>
      </span>
      <button
        type="button"
        onClick={() => onOpenDay(activeMobileDay)}
        className="ml-auto inline-flex h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-[var(--pill)] px-2.5 text-[12px] font-medium text-foreground hover:bg-muted"
      >
        <Plus className="size-3.5" aria-hidden="true" />
        {m.putReel}
      </button>
    </div>
  );

  const renderMobileList = () => (
    <div className="flex min-w-0 flex-col" data-testid="mediaplan-mobile-list">
      {byDay.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-5 text-[13px] text-muted-foreground">
          {m.listEmpty}
        </p>
      ) : (
        byDay.slice(0, daysShown).map((day) => {
          const rel = relativeDay(day.date);
          return (
            <div key={day.date} className="mt-3 min-w-0 first:mt-0">
              <div className="flex min-w-0 items-baseline justify-between gap-2 px-0.5">
                <button
                  type="button"
                  onClick={() => onOpenDay(day.date)}
                  className="min-w-0 cursor-pointer truncate text-left text-[15px] font-semibold"
                >
                  {rel ? `${rel}, ` : ""}
                  {dayLabel(day.date, t.locale)}
                </button>
                <span className="shrink-0 text-[12px] text-muted-foreground">{m.dayOuts(day.items.length)}</span>
              </div>
              {autopilotHold && day.items.some((it) => planStatus(it, nowMs) === "planned") && (
                <div className="mt-1">
                  <AutopilotHoldNote hold={autopilotHold} />
                </div>
              )}
              <div className="mt-2 flex min-w-0 flex-col gap-2.5">
                {day.items.map((it) => renderMobileReelCard(it, day.date))}
              </div>
            </div>
          );
        })
      )}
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
  );

  const renderFeedPreview = () => (
    <section className="min-w-0" aria-label={m.feedTitle} data-testid="mediaplan-feed">
      <div className="rounded-2xl border border-border bg-card p-3">
        <div className="flex items-center gap-2.5 pb-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-[var(--pill)] text-[13px] font-bold uppercase text-foreground">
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
          <div className="grid grid-cols-3 gap-1 overflow-hidden rounded-xl">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="aspect-[9/16] rounded-md bg-muted/60" />
            ))}
            <p className="col-span-3 px-2 py-3 text-center text-[12px] text-muted-foreground">
              {m.feedEmpty}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-1 overflow-hidden rounded-xl">
            {feed.map((it) => {
              const isPlanned = isInPlan(it, nowMs);
              const dKey = dayKeyOf(it.scheduledFor);
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => dKey && onOpenDay(dKey)}
                  className="group relative aspect-[9/16] overflow-hidden rounded-md bg-muted text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ReelThumb916 item={it} className="size-full rounded-none" compact />
                  {(!it.generated || it.generated.kind === "video" || it.generated.kind === "avatar") && (
                    <Play
                      className="absolute right-1 top-1 size-3 fill-white text-white drop-shadow"
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={cn(
                      "absolute bottom-1 left-1 rounded px-1 py-0.5 text-[9px] font-bold leading-none",
                      isPlanned ? "bg-black/75 text-white" : "bg-black/55 text-white/80",
                    )}
                  >
                    {formatSlotDay(it.scheduledFor, t.locale).replace(/^[^,]+,\s*/, "")}
                    {isPlanned ? ` · ${m.feedPlanned}` : ""}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );

  const renderChronologicalList = () => (
    <section className="min-w-0" aria-label={m.listTitle} data-testid="mediaplan-list">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-[17px] font-semibold">{m.listTitle}</h2>
        {byDay.length > 0 && (
          <span className="min-w-0 max-w-full basis-full break-words text-[12px] text-muted-foreground sm:basis-auto">
            {m.listHint}
          </span>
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
  );

  return (
    <div className="mt-3 w-full min-w-0 sm:mt-5">
      {items.length === 0 && (
        <div
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-card/60 px-4 py-3.5"
          data-testid="mediaplan-empty"
        >
          <div className="min-w-0 max-w-[540px]">
            <div className="text-[15px] font-semibold">{m.emptyTitle}</div>
            <p className="mt-1 text-[13px] text-muted-foreground">{m.emptyText}</p>
          </div>
          <Button variant="hero" size="lg" className={`sm:w-auto ${cabinetCtaClass}`} onClick={onCreate}>
            {t.calendar.dayAdd}
          </Button>
        </div>
      )}

      {/* Фильтр площадок + переключатель вида (компактно на мобилке) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={m.tabsAria}
          className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]"
          data-testid="mediaplan-tabs"
        >
          {tabs.map((x) => {
            const active = tab === x.id;
            return (
              <button
                key={x.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setTab(x.id);
                  setDaysShown(DAY_PAGE);
                }}
                className={cn(
                  "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-colors sm:h-9 sm:px-3.5 sm:text-[13px]",
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                <span>{x.label}</span>
                <span
                  className={cn(
                    "text-[11px] font-medium sm:text-[12px]",
                    active ? "text-background/75" : "text-muted-foreground",
                  )}
                >
                  {x.count} {m.tabPlanned}
                </span>
              </button>
            );
          })}
        </div>

        <div
          role="tablist"
          aria-label={m.viewsAria}
          className="inline-flex max-w-full items-center rounded-full border border-border bg-card p-0.5"
          data-testid="mediaplan-views"
        >
          {(
            [
              { id: "week", label: m.viewWeek },
              { id: "grid", label: m.viewGrid },
              { id: "platforms", label: m.viewPlatforms },
            ] as const
          ).map((v) => {
            const active = view === v.id;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setView(v.id)}
                className={cn(
                  "cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold transition-colors sm:px-3 sm:py-1.5",
                  active
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {v.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Сводка: компактная 2-рядная сетка на 390px, чтобы на первом экране сразу были дни и карточка 9:16 */}
      <div className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:mt-4 sm:grid-cols-3 sm:gap-3">
        <div
          className="col-span-2 hidden min-w-0 rounded-2xl border border-border bg-card px-3 py-2.5 sm:col-span-1 sm:block sm:p-3.5"
          data-testid="mediaplan-next"
        >
          <div className={cardLabel}>{m.nextTitle}</div>
          {next && nextWhen && nextParts ? (
            <>
              <div className="mt-0.5 text-[14px] font-semibold leading-snug sm:mt-1 sm:text-[15px]">
                {nextWhen}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground sm:text-[12px]">
                <span className="font-medium text-foreground">
                  {m.inTime(nextParts.days, nextParts.hours, nextParts.minutes)}
                </span>
                {itemPlatforms(next, connected).length > 0 && (
                  <span>· {itemPlatforms(next, connected).map((p) => PLATFORM_LABEL[p]).join(" + ")}</span>
                )}
              </div>
              {autopilotHold && planStatus(next, nowMs) === "planned" && (
                <div className="mt-1.5">
                  <AutopilotHoldNote hold={autopilotHold} />
                </div>
              )}
            </>
          ) : (
            <p className="mt-1 text-[12px] text-muted-foreground sm:text-[13px]">{m.nextNone}</p>
          )}
        </div>

        <div
          className="min-w-0 rounded-2xl border border-border bg-card px-3 py-2.5 sm:p-3.5"
          data-testid="mediaplan-planned"
        >
          <div className={cardLabel}>{m.planTitle}</div>
          <div className="mt-0.5 text-[15px] font-semibold sm:mt-1 sm:text-[16px]">
            {m.planCount(countForTab(planned, connected, tab))}
          </div>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-[12px]">
            {lastDayKey ? m.planLast(dayLabel(lastDayKey, t.locale)) : m.planEmpty}
          </p>
        </div>

        {onOpenStats ? (
          <button
            type="button"
            onClick={onOpenStats}
            aria-label={m.outOpen}
            className="group min-w-0 cursor-pointer rounded-2xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-3.5"
            data-testid="mediaplan-published"
          >
            <div className="flex items-center gap-1">
              <div className={cardLabel}>{m.outTitle}</div>
              <ChevronRight className="size-3 shrink-0 text-muted-foreground sm:size-3.5" aria-hidden="true" />
            </div>
            <div className="mt-0.5 text-[15px] font-semibold sm:mt-1 sm:text-[16px]">
              {m.planCount(countForTab(published, connected, tab))}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-[12px]">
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
            className="min-w-0 rounded-2xl border border-border bg-card px-3 py-2.5 sm:p-3.5"
            data-testid="mediaplan-published"
          >
            <div className={cardLabel}>{m.outTitle}</div>
            <div className="mt-0.5 text-[15px] font-semibold sm:mt-1 sm:text-[16px]">
              {m.planCount(countForTab(published, connected, tab))}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-[12px]">
              {published.length === 0
                ? m.outNone
                : viewsTotal !== null
                  ? m.outViews(fmt(viewsTotal))
                  : m.outNoViews}
            </p>
          </div>
        )}
      </div>

      {moveNotice && (
        <p className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
          {moveNotice}
        </p>
      )}

      {/* Основная рабочая область: Неделя / Сетка / По площадкам */}
      {view === "week" && (
        <section className="mt-4 min-w-0 sm:mt-5" aria-label={m.weekTitle} data-testid="mediaplan-week">
          <div className="hidden flex-wrap items-center justify-between gap-2 md:flex">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold sm:text-[17px]">{m.weekTitle}</h2>
              {onMoveReel && (
                <p className="mt-0.5 hidden text-[12px] text-muted-foreground md:block">{m.dragHint}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full px-2.5"
                aria-label={m.weekPrev}
                onClick={() => setWeekStart((w) => shiftMoscowDateKey(w, -7))}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
              <span className="min-w-[108px] text-center text-[12px] font-semibold sm:min-w-[116px] sm:text-[13px]">
                {weekRangeText}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full px-2.5"
                aria-label={m.weekNext}
                onClick={() => setWeekStart((w) => shiftMoscowDateKey(w, 7))}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
              {weekStart !== weekStartKey(today) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-full px-3 text-[12px]"
                  onClick={() => {
                    setWeekStart(weekStartKey(today));
                    setMobileDay(today);
                  }}
                >
                  {m.weekToday}
                </Button>
              )}
            </div>
          </div>

          {/* Десктоп: 7-колоночная недельная доска с вертикальными превью 9:16 */}
          <div className="mt-3 hidden overflow-x-auto pb-1 [scrollbar-width:thin] md:block">
            <div className="grid min-w-[910px] grid-cols-7 gap-2.5">
              {days.map((d) => {
                const { wd, dayNum } = columnDayParts(d, t.locale);
                const isToday = d === today;
                const dayItems = itemsByDayMap.get(d) ?? [];
                const isDropping = dropDay === d && dragId !== null;
                return (
                  <div
                    key={d}
                    onDragOver={(e) => onDayDragOver(e, d)}
                    onDragLeave={() => {
                      if (dropDay === d) setDropDay(null);
                    }}
                    onDrop={(e) => onDayDrop(e, d)}
                    className={cn(
                      "flex min-h-[380px] min-w-0 flex-col gap-2 rounded-2xl border bg-card p-2 transition-colors",
                      isDropping
                        ? "border-dashed border-foreground/70 bg-foreground/5"
                        : isToday
                          ? "border-foreground/50"
                          : "border-border",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDay(d)}
                      aria-label={m.cellLabel(dayLabel(d, t.locale), dayItems.length)}
                      aria-current={isToday ? "date" : undefined}
                      className="flex w-full cursor-pointer items-baseline justify-between rounded-lg px-1 py-0.5 text-left transition-colors hover:bg-muted/60"
                    >
                      <span className="truncate text-[12px] font-medium text-muted-foreground">
                        {wd}
                        {isToday ? ` · ${m.todayShort}` : ""}
                      </span>
                      <span
                        className={cn(
                          "text-[15px] font-bold",
                          isToday ? "text-foreground underline underline-offset-4" : "text-foreground",
                        )}
                      >
                        {dayNum}
                      </span>
                    </button>

                    <div className="flex flex-1 flex-col gap-2">
                      {dayItems.map((it) => {
                        const st = planStatus(it, nowMs);
                        const platforms = itemPlatforms(it, connected);
                        const movable = canMoveItem(it);
                        const isDragging = dragId === it.id;
                        return (
                          <div
                            key={it.id}
                            draggable={movable}
                            onDragStart={(e) => movable && onCardDragStart(e, it.id)}
                            onDragEnd={() => {
                              setDragId(null);
                              setDropDay(null);
                            }}
                            onClick={() => onOpenDay(d)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onOpenDay(d);
                              }
                            }}
                            className={cn(
                              "group flex flex-col rounded-xl border border-border/70 bg-muted/40 p-1.5 text-left transition-all hover:border-foreground/40",
                              movable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                              isDragging && "scale-[0.98] opacity-60 ring-2 ring-dashed ring-foreground/60",
                              movingId === it.id && "opacity-50",
                            )}
                          >
                            <div className="mb-1.5 flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-0.5 text-[12px] font-bold tabular-nums">
                                {movable && (
                                  <GripVertical
                                    className="size-3 shrink-0 text-muted-foreground/60"
                                    aria-hidden="true"
                                  />
                                )}
                                {formatSlotTime(it.scheduledFor, t.locale)}
                              </span>
                              <PlatformBadges platforms={platforms} />
                            </div>

                            <ReelThumb916 item={it} className="w-full" />

                            <div className="mt-1.5 flex items-center justify-between gap-1">
                              <StatusPill status={st} labels={statusLabels} />
                            </div>

                            <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                              {it.hook || it.caption || t.calendar.typeRegular}
                            </p>
                          </div>
                        );
                      })}

                      {isDropping && (
                        <div className="flex h-12 items-center justify-center rounded-xl border-2 border-dashed border-foreground/60 bg-foreground/5 text-[11px] font-semibold text-foreground">
                          {m.dropHere}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenDay(d)}
                      className="mt-auto inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-border text-[12px] font-medium text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      <span>{m.addSlot.replace(/^\+\s*/, "")}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Мобильная версия (< md): единый блок расписания с переключателем «По дням | Списком» */}
          <div
            className="mt-1 min-w-0 rounded-[22px] border border-border bg-card/40 p-2 md:hidden"
            data-testid="mediaplan-mobile-week"
            onTouchStart={mobileMode === "days" ? onMobileTouchStart : undefined}
            onTouchEnd={mobileMode === "days" ? onMobileTouchEnd : undefined}
          >
            <div className="flex min-w-0 flex-col gap-2">
              <div
                role="tablist"
                aria-label={m.mobileModeAria}
                className="inline-flex shrink-0 items-center self-start rounded-full border border-border bg-background p-[3px]"
                data-testid="mediaplan-mobile-mode"
              >
                {(
                  [
                    { id: "days", label: m.mobileByDays },
                    { id: "list", label: m.mobileList },
                  ] as const
                ).map((x) => {
                  const active = mobileMode === x.id;
                  return (
                    <button
                      key={x.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setMobileMode(x.id)}
                      className={cn(
                        "cursor-pointer whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                        active ? "bg-foreground font-semibold text-background" : "text-muted-foreground",
                      )}
                    >
                      {x.label}
                    </button>
                  );
                })}
              </div>
              {mobileMode === "days" && (
                <div className="flex min-w-0 items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label={m.weekPrev}
                    onClick={() => setWeekStart((w) => shiftMoscowDateKey(w, -7))}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground"
                  >
                    <ChevronLeft className="size-4" aria-hidden="true" />
                  </button>
                  <span className="whitespace-nowrap px-0.5 text-[12px] font-medium">{weekRangeText}</span>
                  <button
                    type="button"
                    aria-label={m.weekNext}
                    onClick={() => setWeekStart((w) => shiftMoscowDateKey(w, 7))}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-[var(--pill)] text-foreground"
                  >
                    <ChevronRight className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWeekStart(weekStartKey(today));
                      setMobileDay(today);
                    }}
                    className="inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full border border-border bg-[var(--pill)] px-2 text-[12px] font-medium text-foreground"
                  >
                    {m.weekToday}
                  </button>
                </div>
              )}
            </div>

            {mobileMode === "days" ? (
              <>
                <div className="mt-3">{renderMobileDayStrip()}</div>
                <div className="mt-3 flex items-baseline justify-between gap-2 px-0.5">
                  <b className="min-w-0 truncate text-[15px] font-semibold">{longDayLabel(activeMobileDay)}</b>
                  <span className="shrink-0 text-[12px] text-muted-foreground">{m.dayOuts(mobileItems.length)}</span>
                </div>
                {autopilotHold && mobileItems.some((it) => planStatus(it, nowMs) === "planned") && (
                  <div className="mt-1.5">
                    <AutopilotHoldNote hold={autopilotHold} />
                  </div>
                )}
                <div className="mt-2 flex min-w-0 flex-col gap-2.5">
                  {mobileItems.length === 0 && mobileFreeSlots.length === 0 && (
                    <div className="flex flex-col items-start gap-2.5 rounded-2xl border border-dashed border-border bg-card/60 px-4 py-4">
                      <p className="text-[13px] text-muted-foreground">{m.dayEmptyShort}</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 rounded-full px-3.5 text-[12px]"
                        onClick={() => onOpenDay(activeMobileDay)}
                      >
                        {m.openDay}
                      </Button>
                    </div>
                  )}
                  {mobileItems.map((it) => renderMobileReelCard(it, activeMobileDay))}
                  {mobileFreeSlots.map((time) => renderMobileFreeSlot(time))}
                </div>
              </>
            ) : (
              <div className="mt-3">{renderMobileList()}</div>
            )}
          </div>

          <p className="mt-2.5 text-[12px] text-muted-foreground">{slotsText}</p>

          {/* Ниже недельной доски оставляем быструю ленту дней и превью сетки для редактирования подписей и публикации */}
          <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="hidden min-w-0 md:block">{renderChronologicalList()}</div>
            <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
              <h2 className="mb-3 text-[17px] font-semibold">{m.feedTitle}</h2>
              {renderFeedPreview()}
            </div>
          </div>
        </section>
      )}

      {/* Вид 2: Сетка профиля + очередь */}
      {view === "grid" && (
        <section className="mt-4 min-w-0 sm:mt-5" aria-label={m.viewGrid} data-testid="mediaplan-grid-view">
          <div className="grid min-w-0 gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
            <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
              <h2 className="mb-2.5 text-[16px] font-semibold sm:mb-3 sm:text-[17px]">{m.feedTitle}</h2>
              {renderFeedPreview()}
            </div>
            <div className="min-w-0">{renderChronologicalList()}</div>
          </div>
        </section>
      )}

      {/* Вид 3: Временная лента по площадкам */}
      {view === "platforms" && (
        <section
          className="mt-4 min-w-0 sm:mt-5"
          aria-label={m.viewPlatforms}
          data-testid="mediaplan-platforms-view"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold sm:text-[17px]">{m.viewPlatforms}</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full px-2.5"
                aria-label={m.weekPrev}
                onClick={() => setWeekStart((w) => shiftMoscowDateKey(w, -7))}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
              <span className="min-w-[108px] text-center text-[12px] font-semibold sm:min-w-[116px] sm:text-[13px]">
                {weekRangeText}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-full px-2.5"
                aria-label={m.weekNext}
                onClick={() => setWeekStart((w) => shiftMoscowDateKey(w, 7))}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Мобильная версия «По площадкам» (< md): полоса дней + свайп + карточки по каждой площадке без сжатия */}
          <div
            className="mt-2.5 md:hidden"
            onTouchStart={onMobileTouchStart}
            onTouchEnd={onMobileTouchEnd}
          >
            {renderMobileDayStrip()}
            <div className="mt-3 flex flex-col gap-3">
              {PLAN_PLATFORMS.map((pl) => {
                const plItems = mobileItems.filter((it) => {
                  const pls = itemPlatforms(it, connected);
                  return pls.length === 0 ? pl === "instagram" : pls.includes(pl);
                });
                return (
                  <div key={pl} className="min-w-0">
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded-[5px] border border-border bg-[var(--pill)] px-1 text-[9px] font-bold text-foreground">
                        {PLATFORM_SHORT[pl]}
                      </span>
                      <span className="text-[13px] font-semibold">{PLATFORM_LABEL[pl]}</span>
                      <span className="text-[12px] text-muted-foreground">{plItems.length}</span>
                    </div>
                    {plItems.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => onOpenDay(activeMobileDay)}
                        className="inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-xl border border-dashed border-border text-[12px] text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                      >
                        {m.addSlot}
                      </button>
                    ) : (
                      <div className="flex flex-col gap-2">
                        {plItems.map((it) => renderMobileReelCard(it, activeMobileDay))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Десктоп: матрица площадки × 7 дней */}
          <div className="mt-3 hidden overflow-x-auto pb-1 [scrollbar-width:thin] md:block">
            <div className="grid min-w-[980px] grid-cols-[140px_repeat(7,minmax(120px,1fr))] gap-2">
              <div />
              {days.map((d) => {
                const { wd, dayNum } = columnDayParts(d, t.locale);
                const isToday = d === today;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onOpenDay(d)}
                    className={cn(
                      "cursor-pointer rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-muted/60",
                      isToday && "border border-foreground/40 bg-muted/60",
                    )}
                  >
                    <div className="text-[13px] font-bold">
                      {wd} {dayNum}
                    </div>
                    {isToday && (
                      <div className="text-[11px] font-medium text-muted-foreground">{m.todayShort}</div>
                    )}
                  </button>
                );
              })}

              {PLAN_PLATFORMS.map((pl) => (
                <div key={pl} className="contents">
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-[13px] font-semibold">
                    <span className="inline-flex h-5 min-w-[24px] shrink-0 items-center justify-center rounded-[5px] border border-border bg-[var(--pill)] px-1 text-[9px] font-bold text-foreground">
                      {PLATFORM_SHORT[pl]}
                    </span>
                    <span className="truncate">{PLATFORM_LABEL[pl]}</span>
                  </div>
                  {days.map((d) => {
                    const cellItems = (itemsByDayMap.get(d) ?? []).filter((it) => {
                      const pls = itemPlatforms(it, connected);
                      return pls.length === 0 ? pl === "instagram" : pls.includes(pl);
                    });
                    return (
                      <div
                        key={`${pl}-${d}`}
                        className="flex min-h-[116px] min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-card p-1.5"
                      >
                        {cellItems.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => onOpenDay(d)}
                            className="my-auto inline-flex h-8 w-full cursor-pointer items-center justify-center rounded-lg border border-dashed border-border text-[11px] text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                          >
                            {m.addSlot}
                          </button>
                        ) : (
                          cellItems.map((it) => {
                            const st = planStatus(it, nowMs);
                            const movable = canMoveItem(it);
                            return (
                              <div
                                key={it.id}
                                className="flex min-w-0 gap-2 rounded-lg bg-muted/50 p-1.5"
                              >
                                <button
                                  type="button"
                                  onClick={() => onOpenDay(d)}
                                  className="w-[48px] shrink-0 cursor-pointer"
                                >
                                  <ReelThumb916 item={it} className="w-[48px] rounded-md" compact />
                                </button>
                                <div className="flex min-w-0 flex-1 flex-col gap-1">
                                  <span className="text-[11px] font-bold tabular-nums">
                                    {formatSlotTime(it.scheduledFor, t.locale)}
                                  </span>
                                  <p className="truncate text-[11px] text-muted-foreground">
                                    {it.hook || it.caption || t.calendar.typeRegular}
                                  </p>
                                  <StatusPill status={st} labels={statusLabels} />
                                  {movable && (
                                    <div className="mt-auto flex gap-1 pt-0.5">
                                      <button
                                        type="button"
                                        disabled={movingId === it.id}
                                        onClick={() =>
                                          void handleMove(it.id, shiftMoscowDateKey(d, -1))
                                        }
                                        className="cursor-pointer rounded bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground disabled:opacity-50"
                                      >
                                        {m.movePrevDay}
                                      </button>
                                      <button
                                        type="button"
                                        disabled={movingId === it.id}
                                        onClick={() =>
                                          void handleMove(it.id, shiftMoscowDateKey(d, 1))
                                        }
                                        className="cursor-pointer rounded bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground disabled:opacity-50"
                                      >
                                        {m.moveNextDay}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
