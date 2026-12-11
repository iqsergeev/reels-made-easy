import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Library, ListChecks, LoaderCircle, RotateCcw, X } from "lucide-react";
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
 * Сборка закончилась: есть неподтверждённые ролики - «проверь и подтверди» с кнопкой к «Ждут проверки» в «Цехе»,
 * всё подтверждено - «ролики в «Моём контенте»» со ссылкой туда. Сбой - понятная строка с «Повторить».
 */
export function BuildProgressStrip({
  batches,
  statuses = {},
  onOpenLibrary,
  onRetry,
  failedOnly = false,
  reviewPending = 0,
  autoApprove = true,
  onOpenReview,
}: {
  batches: readonly CabinetBatch[];
  /** Статусы последних партий (id → status): ушедшая из работы партия - «ready» или «failed». */
  statuses?: Readonly<Record<string, string>>;
  onOpenLibrary: () => void;
  /** «Повторить» у сбоя: снова собрать заготовки, которые не собрались. */
  onRetry?: (() => void) | undefined;
  /** «Цех» 2.0: ход сборки и готовые ролики видны карточками в самом «Цехе», здесь - только строка сбоя. */
  failedOnly?: boolean;
  /** Сколько собранных роликов ждут «Подтвердить» в «Цехе» (approved_at пустой). */
  reviewPending?: number;
  /** Автоподтверждение: готовое само уходит в «Мой контент». Выключено - готовое ждёт проверки в «Цехе». */
  autoApprove?: boolean;
  /** Кнопка к списку «Ждут проверки» в «Цехе». */
  onOpenReview?: (() => void) | undefined;
}) {
  const t = useT();
  const s = t.buildStrip;
  const prev = useRef<Set<string>>(new Set(batches.map((b) => b.id)));
  const [finished, setFinished] = useState(0);
  const [failed, setFailed] = useState(0);

  useEffect(() => {
    const now = new Set(batches.map((b) => b.id));
    let done = 0;
    let bad = 0;
    for (const id of prev.current) {
      if (now.has(id)) continue;
      // Сбой нельзя показывать как «Готово» (1.172): смотрим итоговый статус партии.
      if (statuses[id] === "failed") bad += 1;
      else done += 1;
    }
    prev.current = now;
    if (done) setFinished((n) => n + done);
    if (bad) setFailed((n) => n + bad);
  }, [batches, statuses]);

  if (!batches.length && !finished && !failed) return null;
  if (failedOnly && !failed) return null;
  const rows = batches.slice(0, BUILD_STRIP_ROWS);
  const more = batches.length - rows.length;
  const reels = batches.reduce((n, b) => n + Math.max(1, b.sourceCount), 0);
  // «В Библиотеке» - только когда ролики правда подтверждены; иначе зовём проверить их в «Цехе».
  const toReview = reviewPending > 0 && Boolean(onOpenReview);

  return (
    <div
      className="mb-4 min-w-0 rounded-lg border border-border bg-card p-3 text-sm"
      data-testid="build-strip"
      role="status"
      aria-live="polite"
    >
      {batches.length > 0 && !failedOnly && (
        <>
          <div className="flex min-w-0 items-center gap-2">
            <LoaderCircle className="size-4 shrink-0 animate-spin text-brand" aria-hidden="true" />
            <span className="min-w-0 font-semibold">{s.title(reels)}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{autoApprove ? s.note : s.noteReview}</p>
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
      {failed > 0 && (
        <div
          className={cn(
            "flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between",
            batches.length > 0 && !failedOnly && "mt-3 border-t border-border pt-3",
          )}
          data-testid="build-strip-failed"
          role="alert"
        >
          <span className="flex min-w-0 items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block font-semibold">{s.failed(failed)}</span>
              <span className="block text-xs text-muted-foreground">{onRetry ? s.failedHint : s.failedHintNoRetry}</span>
            </span>
          </span>
          <div className="flex shrink-0 gap-2">
            {onRetry && (
              <Button
                variant="outline"
                size="sm"
                className="flex-1 sm:flex-none"
                onClick={() => {
                  setFailed(0);
                  onRetry();
                }}
                data-testid="build-strip-retry"
              >
                <RotateCcw /> {s.retry}
              </Button>
            )}
            <Button variant="ghost" size="sm" aria-label={s.dismiss} onClick={() => setFailed(0)}>
              <X />
            </Button>
          </div>
        </div>
      )}
      {finished > 0 && !failedOnly && (
        <div
          className={cn(
            "flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between",
            (batches.length > 0 || failed > 0) && "mt-3 border-t border-border pt-3",
          )}
          data-testid="build-strip-done"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Check className="size-4 shrink-0 text-brand" aria-hidden="true" />
            <span className="min-w-0">{toReview ? s.doneReview(finished) : s.done(finished)}</span>
          </span>
          <div className="flex shrink-0 gap-2">
            {toReview ? (
              <Button
                variant="outline"
                size="sm"
                className="flex-1 sm:flex-none"
                onClick={onOpenReview}
                data-testid="build-strip-review"
              >
                <ListChecks /> {s.openReview(reviewPending)}
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                className="flex-1 sm:flex-none"
                onClick={onOpenLibrary}
                data-testid="build-strip-library"
              >
                <Library /> {s.openLibrary}
              </Button>
            )}
            <Button variant="ghost" size="sm" aria-label={s.dismiss} onClick={() => setFinished(0)}>
              <X />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
