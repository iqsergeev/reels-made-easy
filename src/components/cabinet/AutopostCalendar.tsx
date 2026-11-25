import { useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { Button, cabinetCtaClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DEFAULT_SLOT_TIMES,
  formatSlotList,
  addCalendarMonths,
  formatMonthTitle,
  formatSlotDay,
  formatSlotTime,
  groupSlotsByDay,
  monthCells,
  moscowDateKey,
  slotIndexOf,
  type SlotTimes,
} from "@/lib/calendar-slots";
import { calendarDaySearch, parseCalendarDay } from "@/lib/calendar-day";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { useServerFn } from "@tanstack/react-start";
import { saveCalendarReelCaption } from "@/lib/calendar-caption.functions";
import { CalendarReelCard, type CalendarDeleteResult } from "./CalendarReelCard";
import type { ConnectedNetworks, PublishNetwork } from "@/lib/publish-targets";
import type { InstagramMusicApi, MusicChoice } from "@/lib/instagram-music";
import type { InstagramReelsSetting } from "@/lib/instagram-trial";
import { PostingSlotsEditor } from "./PostingSlotsEditor";
import { type AutopilotPanelState } from "./AutopilotPanel";
import { AutopilotStatusIndicator } from "./AutopilotStatusIndicator";
import { ProfileGate } from "./ProfileGate";
import type { ProfileTarget } from "@/lib/profile-sections";
import { subscriptionDaysLeft, subscriptionRenewSoon } from "@/lib/subscription";
import { CALENDAR_REEL_KINDS, calendarReelDotClass } from "@/lib/calendar-reel-kind";
import { sortArchiveItems, sortReadyItems, splitLibraryItems } from "@/lib/ready-archive";
import { AccountHandleList, type HandleAccount } from "./AccountHandle";

function parseYearMonth(key: string): { year: number; month: number } {
  const [year, month] = key.split("-").map(Number);
  return { year: year!, month: month! };
}

/** Вкладки «Библиотеки»: «Готовые ролики», «Календарь» и «Архив». */
export type LibraryTab = "ready" | "calendar" | "archive";
export const LIBRARY_TABS: readonly LibraryTab[] = ["ready", "calendar", "archive"];
/** Сколько готовых роликов показываем сразу; дальше - «Показать ещё». */
const READY_PAGE = 12;

function historyDay(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const day = (state as { calendarDay?: unknown }).calendarDay;
  return typeof day === "string" ? day : null;
}

export function AutopostCalendar({
  items,
  autopostActive,
  username = "",
  accounts = [],
  onOpenProfile,
  onCreate,
  onAddReels,
  now,
  slots = DEFAULT_SLOT_TIMES,
  slotsEditable = false,
  onSlotsSaved,
  captionEditable = false,
  rewardEditable = false,
  captionTone = "ty",
  onCaptionSaved,
  subscriptionExpiresAt = null,
  onDeleteReel,
  tab: tabProp,
  onTab,
  connected,
  onPublish,
  music,
  autopilot,
}: {
  items: CabinetCalendarItem[];
  autopostActive: boolean;
  /** Конец оплаченного тарифа (только у платных): за пять дней до конца напоминаем продлить. */
  subscriptionExpiresAt?: string | null;
  username?: string;
  /** Подключённые аккаунты: в заголовке показываем площадку рядом с ником. */
  accounts?: HandleAccount[];
  /**
   * Instagram, тариф и продление живут в «Настройках профиля». Здесь — только строка
   * с кнопкой, которая открывает нужный раздел вкладки.
   */
  onOpenProfile: (section: ProfileTarget) => void;
  onCreate: () => void;
  /** «Добавить ролики» в пустом дне (сегодня или позже): открыть «Студию». */
  onAddReels?: () => void;
  /** Для скриншотов и тестов; по умолчанию текущий момент. */
  now?: Date;
  /** Три времени публикации пользователя по Москве. */
  slots?: SlotTimes;
  /** false — колонки posting_slots ещё нет (до миграции 0015), время не сохранить. */
  slotsEditable?: boolean;
  /** Новое время сохранено (ролики уже перенесены на сервере). Без него редактор не показываем. */
  onSlotsSaved?: (slots: string[]) => void;
  /** false — колонки caption ещё нет (до миграции 0017), свою подпись не сохранить. */
  captionEditable?: boolean;
  /** false — колонки code_word_reward ещё нет (до миграции 0018). */
  rewardEditable?: boolean;
  captionTone?: "ty" | "vy";
  onCaptionSaved?: (p: { id: string; caption: string; codeWord: string; reward: string }) => void;
  /** «Удалить» в карточке ролика: сервер удаляет ролик, родитель убирает его из списка. */
  onDeleteReel?: (id: string) => Promise<CalendarDeleteResult>;
  /** Открытая вкладка «Библиотеки». Без неё - своя: «Готовые ролики», а по ссылке на день - «Календарь». */
  tab?: LibraryTab;
  onTab?: (tab: LibraryTab) => void;
  connected?: ConnectedNetworks;
  onPublish?: (p: {
    id: string;
    batchId: string;
    platforms: PublishNetwork[];
    /** Конкретные аккаунты (несколько аккаунтов одной сети). */
    accountIds?: string[];
    mode: "now" | "schedule";
    music?: MusicChoice;
    reels?: InstagramReelsSetting;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Музыка из каталога Instagram в окне «Опубликовать». */
  music?: InstagramMusicApi;
  autopilot?: (AutopilotPanelState & {
    onOpen: () => void;
  }) | undefined;
}) {
  const t = useT();
  const saveCaption = useServerFn(saveCalendarReelCaption);
  const nowMs = now?.getTime() ?? Date.now();
  const today = moscowDateKey(now);

  const byDate = useMemo(() => {
    const map = new Map<string, CabinetCalendarItem[]>();
    for (const day of groupSlotsByDay(items)) map.set(day.date, day.items);
    return map;
  }, [items]);

  const [openDay, setOpenDay] = useState<string | null>(() =>
    typeof window === "undefined" ? null : parseCalendarDay(window.location.search),
  );
  const [ownTab, setOwnTab] = useState<LibraryTab>(() => (openDay ? "calendar" : "ready"));
  const tab = tabProp ?? ownTab;
  const pickTab = (next: LibraryTab) => {
    setOwnTab(next);
    onTab?.(next);
  };
  const [readyShown, setReadyShown] = useState(READY_PAGE);
  const { ready: readyItems, archive: archiveItems } = useMemo(() => {
    const split = splitLibraryItems(items);
    return { ready: sortReadyItems(split.ready), archive: sortArchiveItems(split.archive) };
  }, [items]);
  const [slotsEditor, setSlotsEditor] = useState<"day" | null>(null);
  const [cursor, setCursor] = useState(() => parseYearMonth(openDay ?? today));
  /** Этот день мы сами положили в историю — «Назад» в браузере его закроет. */
  const dayHistoryRef = useRef(false);

  const slotList = formatSlotList(slots, t.calendar.slotsAnd);
  const editor = (place: "day", className: string) =>
    onSlotsSaved && slotsEditor === place ? (
      <PostingSlotsEditor
        slots={slots}
        editable={slotsEditable}
        onSaved={onSlotsSaved}
        onClose={() => setSlotsEditor(null)}
        className={className}
      />
    ) : null;
  const toggleEditor = (place: "day") => setSlotsEditor((cur) => (cur === place ? null : place));

  const cells = monthCells(cursor.year, cursor.month, today);
  const selectedItems = openDay ? (byDate.get(openDay) ?? []) : [];
  const title = formatMonthTitle(cursor.year, cursor.month, t.locale);

  const showMonth = (date: string) => {
    const parsed = parseYearMonth(date);
    setCursor((c) => (c.year === parsed.year && c.month === parsed.month ? c : parsed));
  };

  useEffect(() => {
    const syncFromUrl = () => {
      const day = parseCalendarDay(window.location.search);
      setOpenDay(day);
      setSlotsEditor(null);
      dayHistoryRef.current = historyDay(window.history.state) === day;
      if (day) {
        showMonth(day);
        pickTab("calendar");
      }
    };

    // Прямая ссылка ?day=: «Назад» должен закрыть день, а не уйти из кабинета.
    const day = parseCalendarDay(window.location.search);
    if (day && historyDay(window.history.state) !== day) {
      const path = window.location.pathname;
      const search = window.location.search;
      window.history.replaceState(
        { calendarDay: null },
        "",
        path + calendarDaySearch(search, null),
      );
      window.history.pushState({ calendarDay: day }, "", path + calendarDaySearch(search, day));
      dayHistoryRef.current = true;
    }

    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goMonth = (delta: number) => {
    setCursor((c) => addCalendarMonths(c.year, c.month, delta));
  };

  const openDayScreen = (date: string) => {
    setSlotsEditor(null);
    showMonth(date);
    setOpenDay(date);
    window.scrollTo({ top: 0 });
    if (typeof window === "undefined") return;
    if (parseCalendarDay(window.location.search) === date) return;
    window.history.pushState(
      { calendarDay: date },
      "",
      window.location.pathname + calendarDaySearch(window.location.search, date),
    );
    dayHistoryRef.current = true;
  };

  const closeDayScreen = () => {
    setSlotsEditor(null);
    setOpenDay(null);
    if (typeof window === "undefined") return;
    const next = window.location.pathname + calendarDaySearch(window.location.search, null);
    const canPop = dayHistoryRef.current && historyDay(window.history.state) === openDay;
    dayHistoryRef.current = false;
    if (canPop) window.history.back();
    // Если «Назад» в истории не снял ?day= (тест или необычный стек) — уберём параметр сами.
    if (parseCalendarDay(window.location.search)) {
      window.history.replaceState({ calendarDay: null }, "", next);
    }
  };

  const reelCard = (item: CabinetCalendarItem, withDay = false) => {
        const past = Date.parse(item.scheduledFor) <= nowMs;
        const published = item.publishStatus === "published";
        const scheduled = item.publishStatus === "scheduled";
        const time = formatSlotTime(item.scheduledFor, t.locale);
        const timeLabel = withDay ? `${formatSlotDay(item.scheduledFor, t.locale)} · ${time}` : time;
        const timeControl =
          !withDay && onSlotsSaved && !published && !scheduled && !past ? (
            <button
              type="button"
              onClick={() => setSlotsEditor("day")}
              aria-label={`${timeLabel} · ${t.calendar.changeSlots}`}
              className="cursor-pointer underline decoration-dotted underline-offset-4 hover:text-foreground"
            >
              {timeLabel}
            </button>
          ) : (
            timeLabel
          );
        return (
          <CalendarReelCard
            key={item.id}
            item={item}
            nowMs={nowMs}
            timeControl={timeControl}
            captionPersistable={captionEditable}
            rewardPersistable={rewardEditable}
            tone={captionTone}
            {...(onCaptionSaved ? { onSaved: onCaptionSaved } : {})}
            {...(onDeleteReel ? { onDelete: onDeleteReel } : {})}
            {...(connected ? { connected } : {})}
            {...(onPublish ? { onPublish } : {})}
            {...(music ? { music } : {})}
            onOpenProfile={onOpenProfile}
            onSave={async ({ id, caption, codeWord, reward }) => {
              const res = await saveCaption({ data: { outputId: id, caption, codeWord, reward } });
              if (!res.ok) return { ok: false as const, error: res.error };
              return res;
            }}
          />
        );
  };

  const dayList = (date: string) => (
    <div className="mt-4 flex flex-col gap-2">
      {onSlotsSaved && (
        <div className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
          <span>{t.calendar.slotsDay(slotList)}</span>
          <button
            type="button"
            aria-expanded={slotsEditor === "day"}
            onClick={() => toggleEditor("day")}
            className="cursor-pointer font-semibold text-foreground underline underline-offset-2 hover:text-brand"
          >
            {t.calendar.changeSlots}
          </button>
        </div>
      )}
      {editor("day", "")}
      {selectedItems.length === 0 && (
        <p className="text-[13px] text-muted-foreground">{t.calendar.dayEmpty}</p>
      )}
      {/* Пустой день сегодня или впереди — сразу в «Студию»; прошедшие пустые дни без кнопки. */}
      {selectedItems.length === 0 && onAddReels && date >= today && (
        <Button variant="hero" size="lg" className={`mt-1 sm:w-auto ${cabinetCtaClass}`} onClick={onAddReels}>
          {t.calendar.dayAdd}
        </Button>
      )}
      {selectedItems.map((item) => reelCard(item))}
    </div>
  );

  return (
    <>
      {/* Без переключателя разделов (v1.63): «Календарь» и «Библиотека» - отдельные пункты боковой
          панели, архив - кнопка справа вверху «Библиотеки» со ссылкой назад. */}
      {tab === "archive" && (
        <button
          type="button"
          onClick={() => pickTab("ready")}
          data-testid="library-back"
          className="mb-2 inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full pr-3 text-[14px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t.library.title}
        </button>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[32px] leading-tight">
            {tab === "calendar" ? t.calendar.title : tab === "archive" ? t.library.archive : t.library.title}
          </h1>
          {(accounts.length ? <AccountHandleList accounts={accounts} /> : username ? <AccountHandleList accounts={[{ platform: "instagram", username }]} /> : null)}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "calendar" && !autopilot && autopostActive && username && (
            <span className="inline-flex min-h-9 items-center rounded-full bg-peach px-4 text-[13px] font-bold text-peach-foreground">
              {t.calendar.autopilot}
            </span>
          )}
          {tab === "ready" && (
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-full px-4"
              onClick={() => pickTab("archive")}
              data-testid="library-archive"
            >
              <Archive aria-hidden="true" />
              {t.library.archive}
              {archiveItems.length > 0 && <span className="text-muted-foreground">{archiveItems.length}</span>}
            </Button>
          )}
        </div>
      </div>

      {autopilot && (
        <AutopilotStatusIndicator className="mt-4" state={autopilot} onOpen={autopilot.onOpen} />
      )}

      {/* Строки «09:00, 13:00 и 18:00 по Москве · Изменить время» под заголовком нет: время меняется в дне календаря. */}

      {/* Тариф и Instagram — во вкладке «Настройки профиля»; здесь строка и кнопка к разделу.
          Карточку «Автопубликация входит в подписку… / Выбрать тариф» без подписки здесь не показываем. */}
      {autopostActive && subscriptionExpiresAt && subscriptionRenewSoon(subscriptionExpiresAt, nowMs) && (
        <ProfileGate
          className="mt-4"
          tone="accent"
          text={t.profile.renewGate(subscriptionDaysLeft(subscriptionExpiresAt, nowMs))}
          action={t.autopost.renew}
          onAction={() => onOpenProfile("plan")}
        />
      )}

      {autopostActive && !username && (
        <ProfileGate
          className="mt-4"
          text={t.autopost.connectNeeded}
          action={t.profile.toInstagram}
          onAction={() => onOpenProfile("instagram")}
        />
      )}

      {tab === "ready" ? (
        <div className="mt-6 flex w-full max-w-[420px] flex-col gap-2" role="tabpanel" aria-label={t.library.ready}>
          {readyItems.length === 0 ? (
            <>
              <p className="text-sm text-muted-foreground">{t.library.readyEmpty}</p>
              <Button variant="hero" size="lg" className={`mt-2 sm:w-auto ${cabinetCtaClass}`} onClick={onCreate}>
                {t.calendar.emptyAction}
              </Button>
            </>
          ) : (
            <>
              <p className="text-[13px] text-muted-foreground">{t.library.readyCount(readyItems.length)}</p>
              {readyItems.slice(0, readyShown).map((item) => reelCard(item, true))}
              {readyItems.length > readyShown && (
                <Button variant="outline" className="mt-2" onClick={() => setReadyShown((n) => n + READY_PAGE)}>
                  {t.library.more}
                </Button>
              )}
            </>
          )}
        </div>
      ) : tab === "archive" ? (
        <div className="mt-6 flex w-full max-w-[420px] flex-col gap-2" role="tabpanel" aria-label={t.library.archiveTitle}>
          {archiveItems.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.library.archiveEmpty}</p>
          ) : (
            <>
              <p className="text-[13px] text-muted-foreground">{t.library.archiveCount(archiveItems.length)}</p>
              {archiveItems.map((item) => reelCard(item, true))}
            </>
          )}
        </div>
      ) : openDay ? (
        <div className="mt-6 w-full max-w-[420px]">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              className="h-auto min-h-11 min-w-0 max-w-full px-3"
              onClick={closeDayScreen}
            >
              {t.calendar.dayBack}
            </Button>
            <h2 className="min-w-0 flex-1 text-[15px] font-semibold first-letter:uppercase">
              {formatSlotDay(`${openDay}T12:00:00+03:00`, t.locale)}
            </h2>
          </div>
          {dayList(openDay)}
        </div>
      ) : (
        <div className="mt-6 w-full max-w-[420px]">
          {items.length === 0 && (
            <div className="mb-6">
              <p className="text-sm text-muted-foreground">{t.calendar.empty}</p>
              <Button variant="hero" size="lg" className={`mt-4 sm:w-auto ${cabinetCtaClass}`} onClick={onCreate}>
                {t.calendar.emptyAction}
              </Button>
            </div>
          )}
          <div className="rounded-2xl border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0"
                aria-label={t.calendar.prevMonth}
                onClick={() => goMonth(-1)}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <div className="text-center text-[15px] font-semibold capitalize">{title}</div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0"
                aria-label={t.calendar.nextMonth}
                onClick={() => goMonth(1)}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>

            <div className="mt-3 grid grid-cols-7 gap-px text-center text-[11px] font-semibold">
              {t.calendar.weekdays.map((label, i) => (
                <div
                  key={`${label}-${i}`}
                  className={cn("py-1", i >= 5 ? "text-muted-foreground/70" : "text-muted-foreground")}
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-px">
              {cells.map((cell) => {
                const dayItems = byDate.get(cell.date) ?? [];
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => openDayScreen(cell.date)}
                    aria-current={cell.isToday ? "date" : undefined}
                    aria-label={t.calendar.dayLabel(cell.day, dayItems.length)}
                    className={cn(
                      "flex min-h-[58px] w-full min-w-0 flex-col items-center rounded-md px-0.5 pb-1 pt-1 text-center transition-colors",
                      !cell.inMonth && "opacity-40",
                      cell.isToday && "bg-accent/50",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-6 items-center justify-center rounded-full text-[13px] font-semibold leading-none",
                        cell.isToday && "bg-peach text-peach-foreground",
                        !cell.isToday && cell.isWeekend && "text-muted-foreground",
                        !cell.isToday && !cell.isWeekend && "text-foreground",
                      )}
                    >
                      {cell.day}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="mt-1.5 flex justify-center gap-[3px]" aria-hidden="true">
                        {slots.map((time, slot) => {
                          // Ролик вне текущей сетки (уже в Zernio по старому времени) — точка по порядку в дне.
                          const item =
                            dayItems.find((it) => slotIndexOf(it.scheduledFor, slots) === slot) ??
                            (dayItems.some((it) => slotIndexOf(it.scheduledFor, slots) === null)
                              ? dayItems[slot]
                              : undefined);
                          return (
                            <span
                              key={time}
                              className={cn(
                                "size-[5px] rounded-full",
                                item ? calendarReelDotClass(item.kind) : "bg-transparent",
                              )}
                            />
                          );
                        })}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <ul
            className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground"
            aria-label={t.calendar.typeLegend}
          >
            {CALENDAR_REEL_KINDS.map((kind) => (
              <li key={kind} className="inline-flex items-center gap-1.5">
                <span className={cn("size-[7px] rounded-full", calendarReelDotClass(kind))} aria-hidden="true" />
                {kind === "reach" ? t.calendar.typeReach : kind === "expert" ? t.calendar.typeExpert : kind === "cuts" ? t.calendar.typeCuts : t.calendar.typeRegular}
              </li>
            ))}
          </ul>
        </div>
      )}

    </>
  );
}
