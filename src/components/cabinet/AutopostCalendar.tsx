import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button, cabinetCtaLgClass } from "@/components/ui/button";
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
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { useServerFn } from "@tanstack/react-start";
import { saveCalendarReelCaption } from "@/lib/calendar-caption.functions";
import { CalendarReelCard, type CalendarDeleteResult } from "./CalendarReelCard";
import { PostingSlotsEditor } from "./PostingSlotsEditor";
import { ProfileGate } from "./ProfileGate";
import type { ProfileSection } from "@/lib/profile-sections";
import { subscriptionDaysLeft, subscriptionRenewSoon } from "@/lib/subscription";
import { CALENDAR_REEL_KINDS, calendarReelDotClass } from "@/lib/calendar-reel-kind";

function parseYearMonth(key: string): { year: number; month: number } {
  const [year, month] = key.split("-").map(Number);
  return { year: year!, month: month! };
}

export function AutopostCalendar({
  items,
  autopostActive,
  username = "",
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
}: {
  items: CabinetCalendarItem[];
  autopostActive: boolean;
  /** Конец оплаченного тарифа (только у платных): за пять дней до конца напоминаем продлить. */
  subscriptionExpiresAt?: string | null;
  username?: string;
  /**
   * Instagram, тариф и продление живут в «Настройках профиля». Здесь — только строка
   * с кнопкой, которая открывает нужный раздел вкладки.
   */
  onOpenProfile: (section: ProfileSection) => void;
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

  // Открываем сегодняшний день, а если на сегодня ничего нет — ближайший день с роликами.
  const initialDay = useMemo(() => {
    if (byDate.has(today)) return today;
    const dates = [...byDate.keys()].sort();
    return dates.find((d) => d >= today) ?? dates.at(-1) ?? today;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [selected, setSelected] = useState(initialDay);
  /** Где открыт редактор времени: под заголовком или в карточке дня. */
  const [slotsEditor, setSlotsEditor] = useState<"header" | "day" | null>(null);
  const slotList = formatSlotList(slots, t.calendar.slotsAnd);
  const editor = (place: "header" | "day", className: string) =>
    onSlotsSaved && slotsEditor === place ? (
      <PostingSlotsEditor
        slots={slots}
        editable={slotsEditable}
        onSaved={onSlotsSaved}
        onClose={() => setSlotsEditor(null)}
        className={className}
      />
    ) : null;
  const toggleEditor = (place: "header" | "day") => setSlotsEditor((cur) => (cur === place ? null : place));
  const [cursor, setCursor] = useState(() => parseYearMonth(initialDay));

  const cells = monthCells(cursor.year, cursor.month, today);
  const selectedItems = byDate.get(selected) ?? [];
  const title = formatMonthTitle(cursor.year, cursor.month, t.locale);

  const goMonth = (delta: number) => {
    setCursor((c) => addCalendarMonths(c.year, c.month, delta));
  };

  const selectDay = (date: string) => {
    setSelected(date);
    const parsed = parseYearMonth(date);
    setCursor((c) => (c.year === parsed.year && c.month === parsed.month ? c : parsed));
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[32px] leading-tight">{t.calendar.title}</h1>
          <p className="mt-2 text-[13px] text-muted-foreground">
            {t.calendar.slotsNote(slotList)}
            {onSlotsSaved && (
              <>
                {" · "}
                <button
                  type="button"
                  aria-expanded={slotsEditor === "header"}
                  onClick={() => toggleEditor("header")}
                  className="cursor-pointer font-semibold text-foreground underline underline-offset-2 hover:text-brand"
                >
                  {t.calendar.changeSlots}
                </button>
              </>
            )}
          </p>
          {username && <p className="mt-1 text-muted-foreground">@{username}</p>}
        </div>
        {autopostActive && username && (
          <span className="inline-flex min-h-9 items-center rounded-full bg-peach px-4 text-[13px] font-bold text-peach-foreground">
            {t.calendar.autopilot}
          </span>
        )}
      </div>

      {editor("header", "mt-4 w-full max-w-[420px]")}

      {/* Тариф и Instagram — во вкладке «Настройки профиля»; здесь строка и кнопка к разделу. */}
      {!autopostActive && (
        <ProfileGate
          className="mt-5"
          text={t.calendar.autopostHint}
          action={t.profile.toPlan}
          onAction={() => onOpenProfile("plan")}
        />
      )}

      {autopostActive && subscriptionExpiresAt && subscriptionRenewSoon(subscriptionExpiresAt, nowMs) && (
        <ProfileGate
          className="mt-4"
          tone="accent"
          text={t.profile.renewGate(subscriptionDaysLeft(subscriptionExpiresAt, nowMs))}
          action={t.autopost.renew}
          onAction={() => onOpenProfile("plan")}
        />
      )}

      {/* Платным — без цены: только подключить Instagram. */}
      {autopostActive && !username && (
        <ProfileGate
          className="mt-4"
          text={t.autopost.connectNeeded}
          action={t.profile.toInstagram}
          onAction={() => onOpenProfile("instagram")}
        />
      )}

      {items.length === 0 ? (
        <div className="mt-8 max-w-[760px]">
          <p className="text-sm text-muted-foreground">{t.calendar.empty}</p>
          <Button variant="hero" size="lg" className={`mt-4 sm:w-auto ${cabinetCtaLgClass}`} onClick={onCreate}>
            {t.calendar.emptyAction}
          </Button>
        </div>
      ) : (
        <div className="mt-6 w-full max-w-[420px]">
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
                const isSelected = cell.date === selected;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => selectDay(cell.date)}
                    aria-current={cell.isToday ? "date" : undefined}
                    aria-pressed={isSelected}
                    aria-label={t.calendar.dayLabel(cell.day, dayItems.length)}
                    className={cn(
                      "flex min-h-[58px] flex-col items-center rounded-md px-0.5 pb-1 pt-1 text-center transition-colors",
                      !cell.inMonth && "opacity-40",
                      isSelected && !cell.isToday && "bg-accent",
                      cell.isToday && !isSelected && "bg-accent/50",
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
                {kind === "reach" ? t.calendar.typeReach : kind === "expert" ? t.calendar.typeExpert : t.calendar.typeRegular}
              </li>
            ))}
          </ul>

          <div className="mt-4 flex flex-col gap-2">
            <div className="text-[13px] font-semibold text-muted-foreground first-letter:uppercase">
              {formatSlotDay(`${selected}T12:00:00+03:00`, t.locale)}
            </div>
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
            {selectedItems.length === 0 && onAddReels && selected >= today && (
              <Button variant="hero" size="lg" className={`mt-1 sm:w-auto ${cabinetCtaLgClass}`} onClick={onAddReels}>
                {t.calendar.dayAdd}
              </Button>
            )}
              {selectedItems.map((item) => {
                const past = Date.parse(item.scheduledFor) <= nowMs;
                const published = item.publishStatus === "published";
                const scheduled = item.publishStatus === "scheduled";
                const timeLabel = formatSlotTime(item.scheduledFor, t.locale);
                const timeControl =
                  onSlotsSaved && !published && !scheduled && !past ? (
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
                    onSave={async ({ id, caption, codeWord, reward }) => {
                      const res = await saveCaption({ data: { outputId: id, caption, codeWord, reward } });
                      if (!res.ok) return { ok: false as const, error: res.error };
                      return res;
                    }}
                  />
                );
              })}
          </div>
        </div>
      )}

    </>
  );
}
