import { cn } from "@/lib/utils";
import { BACKINGS_PER_BATCH } from "@/lib/cabinet-content";
import { useT } from "@/lib/cabinet-i18n";

/** Экран «всё делается само»: прогресс и три этапа с живыми счётчиками. */
export function MagicStep({
  progress,
  total,
  hooks,
}: {
  progress: number;
  /** Сколько роликов реально соберётся: в демо это DEMO_REELS. */
  total: number;
  hooks: number;
}) {
  const t = useT();
  const sorted = Math.min(BACKINGS_PER_BATCH, Math.round((progress / 30) * BACKINGS_PER_BATCH));
  const hooksDone = progress < 30 ? 0 : Math.min(hooks, Math.round(((progress - 30) / 30) * hooks));
  const reelsDone = progress < 60 ? 0 : Math.min(total, Math.round(((progress - 60) / 40) * total));

  const stages = [
    { title: t.magic.sorting, note: t.magic.sortingNote(sorted), from: 0, to: 30 },
    { title: t.magic.writing, note: t.magic.writingNote(hooksDone, hooks), from: 30, to: 60 },
    { title: t.magic.editing, note: t.magic.editingNote(reelsDone, total), from: 60, to: 100 },
  ];

  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.magic.title}</h1>
      <p className="mt-3 text-muted-foreground">{t.magic.lead}</p>

      <div
        className="mt-6 h-3.5 max-w-[760px] overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-valuenow={progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={t.magic.aria}
      >
        <div
          className="h-full bg-peach-gradient transition-[width] duration-150"
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="mt-2 text-[13px] text-muted-foreground">{progress}%</div>

      <div className="mt-7 flex max-w-[760px] flex-col gap-3">
        {stages.map((st) => {
          const done = progress >= st.to;
          const now = progress >= st.from && progress < st.to;
          return (
            <div
              key={st.title}
              className={cn(
                "flex items-center gap-4 rounded-lg border p-5",
                now ? "border-peach bg-accent" : "border-border bg-card",
              )}
            >
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-full text-[15px] font-bold",
                  done || now
                    ? "bg-peach text-peach-foreground"
                    : "bg-secondary text-muted-foreground",
                )}
              >
                {done ? "✓" : now ? "•" : ""}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{st.title}</div>
                <div className="text-sm text-muted-foreground">{st.note}</div>
              </div>
              <span
                className={cn(
                  "text-[13px] font-semibold",
                  done ? "text-brand" : now ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {done ? t.magic.done : now ? t.magic.now : t.magic.wait}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
}
