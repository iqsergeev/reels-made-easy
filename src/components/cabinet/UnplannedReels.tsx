import { useState } from "react";
import { CalendarClock, CalendarPlus, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { moscowDateKey, type SlotTimes } from "@/lib/calendar-slots";
import { calendarReelChipClass } from "@/lib/calendar-reel-kind";
import { ReelPosterPreview } from "./ReelPosterPreview";

export type PlanReels = (p: {
  outputIds: string[];
  mode: "nearest" | "at";
  at?: string;
}) => Promise<{ ok: true } | { ok: false; error: string }>;

/**
 * «Ещё не в плане» в «Медиаплане» (T-80): подтверждённые ролики без слота. «В план» - ближайший
 * свободный слот, «Выбрать время» - день и время по Москве. Публикации здесь нет.
 */
export function UnplannedReels({
  items,
  slots,
  onPlan,
}: {
  items: CabinetCalendarItem[];
  slots: SlotTimes;
  onPlan: PlanReels;
}) {
  const t = useT();
  const m = t.mediaplan;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState<CabinetCalendarItem | null>(null);
  const [day, setDay] = useState(() => moscowDateKey());
  const [time, setTime] = useState(slots[0] ?? "09:00");
  if (!items.length) return null;

  const errorText = (code: string) => (code === "full" ? m.planFull : code === "past" ? m.planPast : m.planError);

  async function plan(ids: string[], key: string, at?: string) {
    setBusy(key);
    setError(null);
    try {
      const res = await onPlan({ outputIds: ids, mode: at ? "at" : "nearest", ...(at ? { at } : {}) });
      if (!res.ok) setError(errorText(res.error));
      else setPicking(null);
    } catch {
      setError(m.planError);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mt-6 min-w-0 rounded-2xl border border-border bg-card p-4" data-testid="mediaplan-unplanned">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[18px] font-semibold leading-tight">
            {m.unplannedTitle} <span className="text-muted-foreground">· {items.length}</span>
          </h2>
          <p className="mt-1 max-w-[640px] text-[13px] text-muted-foreground">{m.unplannedHint}</p>
        </div>
        {items.length > 1 && (
          <Button
            type="button"
            variant="outline"
            className="h-11 rounded-full px-4"
            disabled={busy !== null}
            onClick={() => void plan(items.slice(0, 20).map((it) => it.id), "all")}
            data-testid="mediaplan-plan-all"
          >
            {busy === "all" ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <CalendarPlus aria-hidden="true" />}
            {m.planAll(Math.min(items.length, 20))}
          </Button>
        )}
      </div>
      {error && !picking && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map((it) => (
          <li key={it.id} className="flex min-w-0 gap-3 rounded-xl border border-border bg-background p-2" data-testid="mediaplan-unplanned-reel">
            <div className="relative aspect-[9/16] w-[64px] shrink-0 overflow-hidden rounded-md bg-muted">
              {it.url ? (
                <ReelPosterPreview
                  outputId={it.id}
                  src={it.url}
                  posterUrl={it.posterUrl}
                  controls={false}
                  fallbackTitle={it.hook}
                />
              ) : it.posterUrl ? (
                <img src={it.posterUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className={cn("inline-flex w-fit rounded-full px-2 py-0.5 text-[10px] font-bold leading-none", calendarReelChipClass(it.kind))}>
                {it.kind === "reach"
                  ? t.calendar.typeReach
                  : it.kind === "expert"
                    ? t.calendar.typeExpert
                    : it.kind === "cuts"
                      ? t.calendar.typeCuts
                      : it.style === "scenario"
                        ? t.calendar.typeScenario
                        : t.calendar.typeRegular}
              </span>
              <p className="line-clamp-2 min-w-0 break-words text-[13px] font-medium leading-snug">{it.hook || it.caption}</p>
              <div className="mt-auto flex min-w-0 flex-wrap gap-2">
                <Button
                  type="button"
                  variant="hero"
                  className="h-11 rounded-xl px-3 text-[13px]"
                  disabled={busy !== null}
                  onClick={() => void plan([it.id], it.id)}
                  data-testid="mediaplan-plan-nearest"
                >
                  {busy === it.id ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <CalendarPlus aria-hidden="true" />}
                  {m.planNearest}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-xl px-3 text-[13px]"
                  disabled={busy !== null}
                  onClick={() => {
                    setError(null);
                    setPicking(it);
                  }}
                  data-testid="mediaplan-plan-pick"
                >
                  <CalendarClock aria-hidden="true" /> {m.planPick}
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={picking !== null} onOpenChange={(open) => !open && setPicking(null)}>
        <DialogContent className="w-[min(94vw,420px)] max-w-none gap-3 p-4 pt-10" aria-describedby={undefined} data-testid="mediaplan-plan-dialog">
          <DialogTitle className="text-[18px]">{m.planDialogTitle}</DialogTitle>
          <label className="block text-[13px] font-semibold">
            {m.planDay}
            <Input
              type="date"
              value={day}
              min={moscowDateKey()}
              onChange={(e) => setDay(e.target.value)}
              className="mt-1 h-12"
              data-testid="mediaplan-plan-day"
            />
          </label>
          <div>
            <p className="text-[13px] font-semibold">{m.planSlot}</p>
            <div className="mt-1 flex flex-wrap gap-2" role="radiogroup" aria-label={m.planSlot}>
              {slots.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={time === s}
                  onClick={() => setTime(s)}
                  className={cn(
                    "inline-flex min-h-11 min-w-16 items-center justify-center rounded-full border px-4 text-[14px] font-semibold",
                    time === s ? "border-foreground bg-foreground text-background" : "border-border bg-card",
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            type="button"
            variant="hero"
            className="h-12 w-full rounded-xl"
            disabled={busy !== null || !day}
            onClick={() => picking && void plan([picking.id], picking.id, new Date(`${day}T${time}:00+03:00`).toISOString())}
            data-testid="mediaplan-plan-confirm"
          >
            {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {m.planConfirm}
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}
