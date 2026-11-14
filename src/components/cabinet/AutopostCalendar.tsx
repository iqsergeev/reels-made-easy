import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HOOK_STATS, SLOT_TIMES, THUMB_GRADIENTS } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";

/** Слоты до этого индекса считаем уже опубликованными. */
const PUBLISHED_UNTIL = 4;

export function AutopostCalendar({ onDisconnect }: { onDisconnect: () => void }) {
  const t = useT();
  const DEMO_HOOKS = t.calendar.demoHooks;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[32px] leading-tight">{t.calendar.title}</h1>
          <p className="mt-2 text-muted-foreground">{t.calendar.sub}</p>
        </div>
        <span className="inline-flex min-h-9 items-center rounded-full bg-peach px-4 text-[13px] font-bold text-peach-foreground">
          {t.calendar.autopilot}
        </span>
      </div>

      <div className="mt-6 grid max-w-[900px] grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {t.calendar.weekDays.map((day, di) => (
          <div key={day} className="flex flex-col gap-2">
            <div
              className={cn(
                "text-center text-[13px] font-semibold",
                di < 1 ? "text-brand" : "text-muted-foreground",
              )}
            >
              {day}
            </div>
            {SLOT_TIMES.map((time, ti) => {
              const idx = di * 3 + ti;
              const past = idx < PUBLISHED_UNTIL;
              return (
                <div
                  key={time}
                  className={cn(
                    "rounded-md border px-2 pb-2.5 pt-2",
                    past ? "border-peach bg-accent" : "border-border bg-card",
                  )}
                >
                  <div
                    className={cn(
                      "text-[11px] font-bold",
                      past ? "text-brand" : "text-muted-foreground",
                    )}
                  >
                    {time}
                  </div>
                  <div
                    className="mt-1.5 aspect-[9/13] rounded-sm"
                    style={{ background: THUMB_GRADIENTS[idx % THUMB_GRADIENTS.length] }}
                  />
                  <div className="mt-1.5 text-[10px] leading-tight text-muted-foreground">
                    {DEMO_HOOKS[idx % DEMO_HOOKS.length]}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap items-start gap-4">
        <section
          aria-label={t.calendar.statsTitle}
          className="min-w-0 flex-1 basis-[340px] rounded-lg border border-border bg-card p-6 shadow-card"
        >
          <h2 className="text-[17px]">{t.calendar.statsTitle}</h2>
          <div className="mt-1 text-[13px] text-muted-foreground">{t.calendar.statsNote}</div>
          <div className="mt-4 flex flex-col gap-3">
            {HOOK_STATS.map((s, si) => (
              <div key={s.hook}>
                <div className="flex justify-between gap-2 text-sm">
                  <span>{t.calendar.statHooks[si] ?? s.hook}</span>
                  {s.winner && <span className="font-bold text-brand">{t.calendar.winner}</span>}
                </div>
                <div className="mt-1.5 h-3 rounded-full bg-secondary">
                  <div
                    className={cn("h-full rounded-full", s.winner ? "bg-peach" : "bg-input")}
                    style={{ width: s.width }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-label={t.calendar.nextTitle}
          className="min-w-0 flex-1 basis-[280px] rounded-lg border border-peach/60 bg-accent p-6"
        >
          <h2 className="text-[17px]">{t.calendar.nextTitle}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{t.calendar.nextText}</p>
          <Button variant="hero" size="lg" className="mt-4">
            {t.calendar.buildNow}
          </Button>
          <Button variant="ghost" size="lg" className="mt-2 w-full" onClick={onDisconnect}>
            {t.calendar.disconnect}
          </Button>
        </section>
      </div>
    </>
  );
}
