import { Instagram, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatSlotDay, formatSlotTime, groupSlotsByDay } from "@/lib/calendar-slots";
import { useT } from "@/lib/cabinet-i18n";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";

export function AutopostCalendar({
  items,
  autopostActive,
  username = "",
  onDisconnect,
  onConnect,
  onCreate,
  busy = false,
  error = null,
}: {
  items: CabinetCalendarItem[];
  autopostActive: boolean;
  username?: string;
  onDisconnect: () => void;
  onConnect: () => void;
  onCreate: () => void;
  busy?: boolean;
  error?: "connect" | "disconnect" | null;
}) {
  const t = useT();
  const days = groupSlotsByDay(items);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Moscow" });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[32px] leading-tight">{t.calendar.title}</h1>
          <p className="mt-2 text-[13px] text-muted-foreground">{t.calendar.slotsNote}</p>
          {username && <p className="mt-1 text-muted-foreground">@{username}</p>}
        </div>
        {autopostActive && username && (
          <span className="inline-flex min-h-9 items-center rounded-full bg-peach px-4 text-[13px] font-bold text-peach-foreground">
            {t.calendar.autopilot}
          </span>
        )}
      </div>

      {!autopostActive && (
        <p className="mt-5 max-w-[760px] text-sm text-muted-foreground">{t.calendar.autopostHint}</p>
      )}

      {autopostActive && !username && (
        <div className="mt-5">
          <Button variant="hero" size="lg" disabled={busy} onClick={onConnect}>
            {busy ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Instagram aria-hidden="true" />}
            {t.autopost.connect}
          </Button>
        </div>
      )}

      {days.length === 0 ? (
        <div className="mt-8 max-w-[760px]">
          <p className="text-sm text-muted-foreground">{t.calendar.empty}</p>
          <Button variant="hero" size="lg" className="mt-4" onClick={onCreate}>
            {t.calendar.emptyAction}
          </Button>
        </div>
      ) : (
        <div className="mt-6 grid max-w-[900px] grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-[repeat(auto-fill,minmax(126px,1fr))]">
          {days.map((day) => {
            const isToday = day.date === today;
            return (
              <div key={day.date} className="flex flex-col gap-2">
                <div
                  className={cn(
                    "text-center text-[13px] font-semibold",
                    isToday ? "text-brand" : "text-muted-foreground",
                  )}
                >
                  {formatSlotDay(day.items[0]!.scheduledFor, t.locale)}
                </div>
                {day.items.map((item) => {
                  const past = Date.parse(item.scheduledFor) <= Date.now();
                  const published = item.publishStatus === "published";
                  const scheduled = item.publishStatus === "scheduled";
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "rounded-md border px-2 pb-2.5 pt-2",
                        published || past ? "border-peach bg-accent" : "border-border bg-card",
                      )}
                    >
                      <div
                        className={cn(
                          "text-[11px] font-bold",
                          published || past ? "text-brand" : "text-muted-foreground",
                        )}
                      >
                        {formatSlotTime(item.scheduledFor, t.locale)}
                      </div>
                      {item.url ? (
                        <video
                          src={item.url}
                          muted
                          playsInline
                          preload="metadata"
                          className="mt-1.5 aspect-[9/13] w-full rounded-sm object-cover"
                        />
                      ) : (
                        <div className="mt-1.5 aspect-[9/13] rounded-sm bg-muted" />
                      )}
                      <div className="mt-1.5 text-[10px] leading-tight text-muted-foreground">{item.hook}</div>
                      {(published || scheduled) && (
                        <div className="mt-1 text-[10px] font-semibold text-brand">
                          {published ? t.calendar.published : t.calendar.scheduled}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}

      {username && (
        <Button variant="ghost" size="lg" className="mt-6" disabled={busy} onClick={onDisconnect}>
          {t.calendar.disconnect}
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error === "disconnect" ? t.calendar.disconnectError : t.autopost.error}
        </p>
      )}
    </>
  );
}
