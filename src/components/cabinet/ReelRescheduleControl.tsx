import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { moscowDateKey } from "@/lib/calendar-slots";

export type RescheduleReel = (p: {
  data: { outputId: string; scheduledFor: string };
}) => Promise<{ ok: true; scheduledFor: string } | { ok: false; error: string }>;

function mskTime(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "12:00";
  const d = new Date(t + 3 * 3600 * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/**
 * «Изменить дату и время» у ролика в «Медиаплане» (1.668): любая дата и любое время по Москве,
 * в том числе дополнительным роликом в день, где три стандартных слота уже заняты.
 * Описание, режим выхода и звук ролика сохраняются.
 */
export function ReelRescheduleControl({
  outputId,
  scheduledFor,
  today,
  en,
  reschedule,
  onRescheduled,
}: {
  outputId: string;
  scheduledFor: string;
  today: string;
  en: boolean;
  reschedule: RescheduleReel;
  onRescheduled?: ((id: string, scheduledFor: string) => void) | undefined;
}) {
  const tr = (ru: string, eng: string) => (en ? eng : ru);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field =
    "block mt-1 w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2 text-base";

  function start() {
    const t = Date.parse(scheduledFor);
    setDate(Number.isFinite(t) ? moscowDateKey(new Date(t)) : today);
    setTime(mskTime(scheduledFor));
    setError("");
    setOpen(true);
  }

  async function save() {
    if (!date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      setError(tr("Выбери дату и время.", "Pick a date and time."));
      return;
    }
    const iso = new Date(`${date}T${time}:00+03:00`).toISOString();
    if (Date.parse(iso) < Date.now() + 60_000) {
      setError(tr("Выбери время в будущем.", "Pick a time in the future."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await reschedule({ data: { outputId, scheduledFor: iso } });
      if (!res.ok) {
        setError(
          res.error === "busy"
            ? tr(
                "Это время уже занято другим роликом на этом аккаунте. Выбери другое время.",
                "This time is already taken by another video on this account. Choose another time.",
              )
            : res.error === "locked"
              ? tr(
                  "Ролик уже выходит или вышел, перенести его нельзя.",
                  "This video is publishing or published.",
                )
              : res.error === "past"
                ? tr("Выбери время в будущем.", "Pick a time in the future.")
                : tr("Не получилось перенести. Попробуй ещё раз.", "Could not move. Try again."),
        );
        return;
      }
      setOpen(false);
      if (onRescheduled) onRescheduled(outputId, res.scheduledFor);
      else window.location.reload();
    } catch {
      setError(tr("Не получилось перенести. Попробуй ещё раз.", "Could not move. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="inline-flex min-h-11 items-center rounded-lg px-1 text-[13px] font-semibold underline underline-offset-2"
        onClick={start}
        data-testid="reel-reschedule-open"
      >
        {tr("Изменить дату и время", "Change date and time")}
      </button>
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) setOpen(v);
        }}
      >
        <DialogContent
          className="max-h-[88dvh] w-[min(94vw,420px)] max-w-none gap-3 overflow-y-auto p-4 pt-10"
          aria-describedby={undefined}
          data-testid="reel-reschedule-dialog"
        >
          <DialogTitle className="text-[18px]">
            {tr("Дата и время публикации", "Publication date and time")}
          </DialogTitle>
          <p className="text-[13px] text-muted-foreground">
            {tr(
              "По Москве. Можно выбрать любое время, даже если три слота дня уже заняты.",
              "Moscow time. You can pick any time, even if the day's three slots are taken.",
            )}
          </p>
          <label className="block text-sm">
            {tr("Дата", "Date")}
            <input
              type="date"
              className={field}
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              data-testid="reel-reschedule-date"
            />
          </label>
          <label className="block text-sm">
            {tr("Время", "Time")}
            <input
              type="time"
              className={field}
              value={time}
              onChange={(e) => setTime(e.target.value)}
              data-testid="reel-reschedule-time"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            type="button"
            className="h-12 w-full rounded-xl"
            disabled={busy}
            onClick={() => void save()}
          >
            {busy ? tr("Сохраняю…", "Saving…") : tr("Сохранить", "Save")}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
