import { useEffect, useState } from "react";
import { CalendarCheck, CalendarPlus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  defaultPlanSlot,
  formatPlanLabel,
  isFutureSlot,
  mskDayOffset,
  mskIso,
  mskParts,
} from "@/lib/mediaplan-send";

type Lang = "ru" | "en";

const COPY = {
  ru: {
    send: "В медиаплан",
    planned: "В плане",
    titleNew: "Отправить в медиаплан",
    titleMove: "Перенести публикацию",
    lead: "Выбери день и время выхода - по Москве.",
    today: "Сегодня",
    tomorrow: "Завтра",
    in2: "Через 2 дня",
    date: "Дата",
    time: "Время",
    confirm: "Запланировать",
    save: "Сохранить",
    unplan: "Убрать из плана",
    openPlan: "Открыть медиаплан",
    past: "Выбери время в будущем.",
    error: "Не получилось сохранить. Попробуй ещё раз.",
  },
  en: {
    send: "To media plan",
    planned: "Planned",
    titleNew: "Send to media plan",
    titleMove: "Move publication",
    lead: "Pick a day and time - Moscow time.",
    today: "Today",
    tomorrow: "Tomorrow",
    in2: "In 2 days",
    date: "Date",
    time: "Time",
    confirm: "Schedule",
    save: "Save",
    unplan: "Remove from plan",
    openPlan: "Open media plan",
    past: "Pick a time in the future.",
    error: "Could not save. Try again.",
  },
} as const;

export const toMediaplanCopy = (locale: string) => COPY[(locale.startsWith("en") ? "en" : "ru") as Lang];

/** Кнопка под карточкой: «В медиаплан» или «В плане · 20 дек, 18:00». */
export function ToMediaplanButton({
  plannedAt,
  locale,
  onClick,
  testId,
}: {
  plannedAt: string | null;
  locale: string;
  onClick: () => void;
  testId?: string;
}) {
  const c = toMediaplanCopy(locale);
  const label = plannedAt ? c.planned + " · " + formatPlanLabel(plannedAt, locale) : c.send;
  const Icon = plannedAt ? CalendarCheck : CalendarPlus;
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId ?? "to-mediaplan"}
      data-planned={plannedAt ? "true" : "false"}
      title={label}
      className={cn(
        "mt-2 inline-flex h-8 w-full min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors",
        plannedAt
          ? "border border-border bg-[var(--pill)] text-foreground hover:bg-muted"
          : "border border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      <Icon className="size-3.5 shrink-0 text-current" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}

/** Бейдж «В плане» на превью. */
export function PlannedBadge({ locale }: { locale: string }) {
  return (
    <span
      data-testid="content-card-planned"
      className="absolute right-2 bottom-2 inline-flex h-6 items-center rounded-full bg-black/65 px-2.5 text-[11px] font-semibold text-white backdrop-blur-sm"
    >
      {toMediaplanCopy(locale).planned}
    </span>
  );
}

export type PlanSaveResult = { ok: true; scheduledFor: string | null } | { ok: false };

/** Диалог даты и времени публикации. */
export function ToMediaplanDialog({
  open,
  plannedAt,
  title,
  locale,
  nowMs,
  onClose,
  onSave,
  onUnplan,
  onOpenMediaplan,
}: {
  open: boolean;
  plannedAt: string | null;
  title?: string | undefined;
  locale: string;
  nowMs: number;
  onClose: () => void;
  onSave: (iso: string) => Promise<PlanSaveResult>;
  onUnplan?: (() => Promise<PlanSaveResult>) | undefined;
  onOpenMediaplan?: (() => void) | undefined;
}) {
  const c = toMediaplanCopy(locale);
  const initial = mskParts(plannedAt && isFutureSlot(plannedAt, nowMs) ? plannedAt : defaultPlanSlot(nowMs));
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const p = mskParts(plannedAt && isFutureSlot(plannedAt, nowMs) ? plannedAt : defaultPlanSlot(nowMs));
    setDate(p.date);
    setTime(p.time);
    setErr(null);
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plannedAt]);

  const chips = [
    { id: "today", label: c.today, day: mskDayOffset(nowMs, 0) },
    { id: "tomorrow", label: c.tomorrow, day: mskDayOffset(nowMs, 1) },
    { id: "in2", label: c.in2, day: mskDayOffset(nowMs, 2) },
  ];

  const submit = async () => {
    const iso = mskIso(date, time);
    if (!iso || !isFutureSlot(iso, nowMs)) {
      setErr(c.past);
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await onSave(iso).catch(() => ({ ok: false }) as const);
    setBusy(false);
    if (res.ok) onClose();
    else setErr(c.error);
  };

  const unplan = async () => {
    if (!onUnplan) return;
    setBusy(true);
    const res = await onUnplan().catch(() => ({ ok: false }) as const);
    setBusy(false);
    if (res.ok) onClose();
    else setErr(c.error);
  };

  const field =
    "h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-[15px] text-foreground focus-visible:border-foreground/50 focus-visible:outline-none";

  return (
    <Dialog open={open} onOpenChange={(v) => (!v ? onClose() : undefined)}>
      <DialogContent
        className="w-[calc(100vw-2rem)] max-w-[420px] rounded-2xl border border-border bg-card p-5 text-foreground"
        data-testid="to-mediaplan-dialog"
      >
        <DialogTitle className="text-[20px] font-semibold">{plannedAt ? c.titleMove : c.titleNew}</DialogTitle>
        <DialogDescription className="text-[13px] text-muted-foreground">
          {title ? <span className="mb-1 block truncate text-foreground">{title}</span> : null}
          {c.lead}
        </DialogDescription>

        <div className="mt-1 flex flex-wrap gap-2" role="group" data-testid="to-mediaplan-chips">
          {chips.map((ch) => (
            <button
              key={ch.id}
              type="button"
              data-testid={"to-mediaplan-chip-" + ch.id}
              aria-pressed={date === ch.day}
              onClick={() => setDate(ch.day)}
              className={cn(
                "inline-flex h-8 cursor-pointer items-center rounded-full px-3 text-[13px] font-semibold transition-colors",
                date === ch.day ? "bg-foreground text-background" : "bg-[var(--pill)] text-foreground hover:bg-muted",
              )}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-[minmax(0,1fr)_minmax(0,7.5rem)] gap-2">
          <label className="min-w-0 text-[12px] text-muted-foreground">
            {c.date}
            <input
              type="date"
              value={date}
              min={mskDayOffset(nowMs, 0)}
              onChange={(e) => setDate(e.target.value)}
              data-testid="to-mediaplan-date"
              className={cn(field, "mt-1")}
            />
          </label>
          <label className="min-w-0 text-[12px] text-muted-foreground">
            {c.time}
            <input
              type="time"
              step={300}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              data-testid="to-mediaplan-time"
              className={cn(field, "mt-1")}
            />
          </label>
        </div>

        {err ? (
          <p role="alert" className="text-[13px] text-muted-foreground" data-testid="to-mediaplan-error">
            {err}
          </p>
        ) : null}

        <button
          type="button"
          disabled={busy}
          onClick={() => void submit()}
          data-testid="to-mediaplan-confirm"
          className="mt-1 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-full bg-foreground px-5 text-[15px] font-semibold text-background hover:opacity-90 disabled:opacity-60"
        >
          {plannedAt ? c.save : c.confirm}
        </button>
        {plannedAt && (onUnplan || onOpenMediaplan) ? (
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            {onOpenMediaplan ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMediaplan();
                }}
                data-testid="to-mediaplan-open"
                className="cursor-pointer text-[13px] font-semibold text-foreground underline-offset-4 hover:underline"
              >
                {c.openPlan}
              </button>
            ) : null}
            {onUnplan ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void unplan()}
                data-testid="to-mediaplan-unplan"
                className="cursor-pointer text-[13px] text-muted-foreground underline-offset-4 hover:underline"
              >
                {c.unplan}
              </button>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
