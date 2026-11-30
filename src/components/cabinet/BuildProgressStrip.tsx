import { useEffect, useRef, useState } from "react";
import { Check, Library, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CabinetBatch } from "@/lib/cabinet.functions";
import { useT } from "@/lib/cabinet-i18n";
import { cn } from "@/lib/utils";

/** Сколько сборок показываем строками, остальные - одной строкой «и ещё N». */
export const BUILD_STRIP_ROWS = 3;

function batchTime(iso: string, locale: string) {
  return new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/**
 * Сборка роликов идёт отдельно от работы в «Цехе»: компактная плашка сверху, а заготовки,
 * подложки и новые сборки остаются доступны. По реальным статусам партий: «в очереди» или «монтаж».
 * Сборка закончилась - строка «Готово» со ссылкой в «Библиотеку».
 */
export function BuildProgressStrip({
  batches,
  onOpenLibrary,
}: {
  batches: readonly CabinetBatch[];
  onOpenLibrary: () => void;
}) {
  const t = useT();
  const s = t.buildStrip;
  const prev = useRef<Set<string>>(new Set(batches.map((b) => b.id)));
  const [finished, setFinished] = useState(0);

  useEffect(() => {
    const now = new Set(batches.map((b) => b.id));
    let done = 0;
    for (const id of prev.current) if (!now.has(id)) done += 1;
    prev.current = now;
    if (done) setFinished((n) => n + done);
  }, [batches]);

  if (!batches.length && !finished) return null;
  const rows = batches.slice(0, BUILD_STRIP_ROWS);
  const more = batches.length - rows.length;
  const reels = batches.reduce((n, b) => n + Math.max(1, b.sourceCount), 0);

  return (
    <div
      className="mb-4 min-w-0 rounded-lg border border-border bg-card p-3 text-sm"
      data-testid="build-strip"
      role="status"
      aria-live="polite"
    >
      {batches.length > 0 && (
        <>
          <div className="flex min-w-0 items-center gap-2">
            <LoaderCircle className="size-4 shrink-0 animate-spin text-brand" aria-hidden="true" />
            <span className="min-w-0 font-semibold">{s.title(reels)}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{s.note}</p>
          <ul className="mt-2 space-y-2">
            {rows.map((b, i) => {
              const position = batches.slice(0, i).filter((x) => x.status === "queued").length + 1;
              const processing = b.status === "processing";
              return (
                <li key={b.id} className="min-w-0" data-testid="build-strip-row">
                  <div className="flex min-w-0 items-baseline justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate">
                      {s.row(batchTime(b.createdAt, t.locale), Math.max(1, b.sourceCount))}
                    </span>
                    <span className="shrink-0 text-muted-foreground">
                      {processing ? t.queue.montage : t.queue.inQueue(position)}
                    </span>
                  </div>
                  <div
                    className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"
                    aria-hidden="true"
                  >
                    <div
                      className={cn(
                        "h-full rounded-full",
                        processing
                          ? "w-1/2 animate-pulse bg-brand"
                          : "w-[8%] bg-muted-foreground/40",
                      )}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {more > 0 && <p className="mt-2 text-xs text-muted-foreground">{s.more(more)}</p>}
        </>
      )}
      {finished > 0 && (
        <div
          className={cn(
            "flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between",
            batches.length > 0 && "mt-3 border-t border-border pt-3",
          )}
          data-testid="build-strip-done"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Check className="size-4 shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0">{s.done(finished)}</span>
          </span>
          <div className="flex shrink-0 gap-2">
            <Button
              variant="outline"
              size="sm"
              className="flex-1 sm:flex-none"
              onClick={onOpenLibrary}
              data-testid="build-strip-library"
            >
              <Library /> {s.openLibrary}
            </Button>
            <Button variant="ghost" size="sm" aria-label={s.dismiss} onClick={() => setFinished(0)}>
              <X />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
