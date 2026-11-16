import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { reachBuildBar } from "@/lib/reach-build";

/**
 * Плашка сверху кабинета, пока собираются охватные ролики.
 * Пропадает, когда в работе никого не осталось.
 */
export function ReachBuildProgress({
  inWork,
  processing = 0,
  waveTotal = null,
  className,
}: {
  inWork: number;
  processing?: number | undefined;
  waveTotal?: number | null | undefined;
  className?: string | undefined;
}) {
  const t = useT();
  const bar = reachBuildBar({ inWork, processing, waveTotal });
  if (!bar.visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "mb-4 w-full min-w-0 max-w-[900px] rounded-xl border border-border bg-card px-3 py-2.5 sm:px-4",
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <LoaderCircle className="size-4 shrink-0 animate-spin text-brand" aria-hidden="true" />
          <span>{t.reach.processingBar}</span>
        </p>
        <p className="min-w-0 text-sm text-muted-foreground">{t.reach.building(bar.count)}</p>
        {bar.determinate && (
          <span className="text-xs text-muted-foreground">{t.reach.buildProgress(bar.done, bar.total)}</span>
        )}
      </div>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
        {bar.determinate && bar.percent !== null ? (
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-500"
            style={{ width: `${Math.max(bar.percent, 6)}%` }}
          />
        ) : (
          <div className="h-full w-full animate-pulse rounded-full bg-brand/70" />
        )}
      </div>
    </div>
  );
}
