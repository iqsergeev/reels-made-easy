import { Clock3, FileVideo, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Lead } from "./ChoiceChip";
import { plural, reelWord } from "@/lib/cabinet-content";
import type { CabinetBatch } from "@/lib/cabinet.functions";

const backingWord = (n: number) => plural(n, "подложки", "подложек", "подложек");

function batchTime(iso: string) {
  return new Date(iso).toLocaleString("ru-RU", {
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
  const processing = batches.some((b) => b.status === "processing");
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
        {processing ? "Собираем ролики" : "Партия в очереди"}
      </h1>
      <Lead>
        Статус обновляется сам. Как только партия будет готова, ролики появятся здесь — можно
        закрыть вкладку и вернуться позже.
      </Lead>

      <ul className="mt-6 space-y-3">
        {batches.map((b, i) => {
          const position = batches.slice(0, i).filter((x) => x.status === "queued").length + 1;
          return (
            <li key={b.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">
                  Партия от {batchTime(b.createdAt)} · {b.sourceCount} {backingWord(b.sourceCount)}
                </span>
                <span className="text-sm text-muted-foreground">
                  {b.status === "processing"
                    ? "Монтаж"
                    : `В очереди${position > 1 ? ` · ${position}-я` : ""}`}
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
              <p className="mt-2 text-sm text-muted-foreground">
                {b.status === "processing"
                  ? `Собираем ${b.sourceCount} ${reelWord(b.sourceCount)}: накладываем хуки и монтируем.`
                  : "Ждём, когда обработчик возьмёт партию. Обычно это меньше минуты."}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 flex items-start gap-3 rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
        <FileVideo className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
        <p>Исходники не пропадут при обновлении страницы: они сохранены в защищённом хранилище.</p>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button variant="outline" size="lg" onClick={onRefresh} disabled={refreshing}>
          <RefreshCw className={refreshing ? "animate-spin" : undefined} aria-hidden="true" />{" "}
          Обновить
        </Button>
        <Button variant="outline" size="lg" onClick={onNewBatch}>
          Загрузить ещё видео
        </Button>
      </div>
    </section>
  );
}
