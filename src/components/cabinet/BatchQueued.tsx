import { useEffect } from "react";
import { Clock3, LoaderCircle } from "lucide-react";
import type { CabinetBatch } from "@/lib/cabinet.functions";
import { useT } from "@/lib/cabinet-i18n";

function batchTime(iso: string, locale: string) {
  return new Date(iso).toLocaleString(locale, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Партии в очереди и в монтаже — по реальным статусам из базы.
 * Обработчик сохраняет ролики разом, когда партия собрана целиком, поэтому
 * честно показываем этап («в очереди» / «собираем»), а не выдуманные проценты.
 */
export function BatchQueued({
  batches,
  onNewBatch,
  onRefresh,
  refreshing,
}: {
  batches: CabinetBatch[];
  onNewBatch: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const t = useT();
  void onNewBatch;
  void refreshing;
  const processing = batches.some((b) => b.status === "processing");
  // Кнопок «Обновить» и «Загрузить ещё видео» больше нет: список сам обновляется, подложки загружают в чате.
  useEffect(() => {
    const tick = () => onRefresh();
    const id = window.setInterval(tick, 8000);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [onRefresh]);
  return (
    <section className="max-w-[760px]">
      <div className="flex size-12 items-center justify-center rounded-lg bg-accent text-brand">
        {processing ? (
          <LoaderCircle className="size-6 animate-spin" aria-hidden="true" />
        ) : (
          <Clock3 className="size-6" aria-hidden="true" />
        )}
      </div>
      <h1 className="mt-5 text-[32px] leading-tight">
        {processing ? t.queue.building : t.queue.queued}
      </h1>

      <p role="status" className="mt-2 text-[15px] text-muted-foreground">
        {t.queue.assembling(batches.reduce((n, b) => n + Math.max(1, b.sourceCount), 0))} {t.queue.assemblingNote}
      </p>

      <ul className="mt-6 space-y-3">
        {batches.map((b, i) => {
          const position = batches.slice(0, i).filter((x) => x.status === "queued").length + 1;
          return (
            <li key={b.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">
                  {t.queue.batchFrom(batchTime(b.createdAt, t.locale), b.sourceCount)}
                </span>
                <span className="text-sm text-muted-foreground">
                  {b.status === "processing" ? t.queue.montage : t.queue.inQueue(position)}
                </span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div
                  className={
                    b.status === "processing"
                      ? "h-full w-1/3 animate-pulse rounded-full bg-brand"
                      : "h-full w-0"
                  }
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
