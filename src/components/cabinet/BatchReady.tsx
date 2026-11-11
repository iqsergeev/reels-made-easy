import { Button } from "@/components/ui/button";
import { ChoiceChip, Eyebrow, Lead } from "./ChoiceChip";
import { PaywallCard } from "./PaywallCard";
import {
  backingWord,
  DEMO_HOOKS,
  hookWord,
  PERIODS,
  POSTS_PER_DAY,
  reelWord,
  THUMB_GRADIENTS,
  type Period,
  type PeriodId,
} from "@/lib/cabinet-content";
import { DEMO_REELS, type Plan } from "@/lib/plan";

/** Готовая партия. Количество роликов считается от периода,
 *  а в демо отдаём только {DEMO_REELS} штуки — с водяным знаком. */
export function BatchReady({
  plan,
  email,
  period,
  onPeriod,
  total,
  backings,
  hooks,
  nicheLabel,
  briefLine,
  onCalendar,
}: {
  plan: Plan;
  email: string | null;
  period: Period;
  onPeriod: (id: PeriodId) => void;
  total: number;
  backings: number;
  hooks: number;
  nicheLabel: string;
  briefLine: string;
  onCalendar: () => void;
}) {
  const demo = plan !== "active";
  const delivered = demo ? Math.min(DEMO_REELS, total) : total;

  const hookList = Array.from({ length: hooks }, (_, i) => ({
    n: i + 1,
    text: DEMO_HOOKS[i % DEMO_HOOKS.length],
  }));
  const shown = Math.min(delivered, 15);
  const tiles = Array.from({ length: shown }, (_, i) => ({
    bg: THUMB_GRADIENTS[i % THUMB_GRADIENTS.length],
    label: `хук ${(i % hooks) + 1}`,
  }));

  return (
    <>
      <Eyebrow>{demo ? "Демо-партия" : "Партия готова"}</Eyebrow>
      <h1 className="mt-2 text-[32px] leading-tight">
        {delivered} {reelWord(delivered)} {demo ? "готовы" : "собрано"}
      </h1>
      {demo ? (
        <Lead>
          Это демо: ролики с водяным знаком. В полной версии — {total} {reelWord(total)} из{" "}
          {backings} {backingWord(backings)}, на {period.short} при {POSTS_PER_DAY} публикациях в
          день, без знака.
        </Lead>
      ) : (
        <Lead>
          {backings} {backingWord(backings)} × {hooks} {hookWord(hooks)}. Хватит на {period.short}{" "}
          при {POSTS_PER_DAY} публикациях в день.
        </Lead>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2.5">
        <span className="text-sm text-muted-foreground">
          {demo ? "Считать партию на:" : "Партия на:"}
        </span>
        {PERIODS.map((p) => (
          <ChoiceChip
            key={p.id}
            active={p.id === period.id}
            onClick={() => onPeriod(p.id)}
            className="h-11 rounded-full px-5 text-sm"
          >
            {p.label}
          </ChoiceChip>
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <Button variant="hero" size="xl">
          Скачать {delivered} {reelWord(delivered)}
          {demo ? " с водяным знаком" : " и подписи"}
        </Button>
        {!demo && (
          <Button variant="outline" size="xl" onClick={onCalendar}>
            Выкладывать автоматически
          </Button>
        )}
      </div>

      {demo && <PaywallCard email={email} total={total} />}

      <h2 className="mt-9 text-[17px]">Хуки, которые подобрались сами</h2>
      <div className="mt-1 text-[13px] text-muted-foreground">
        под нишу «{nicheLabel}» · {briefLine}
      </div>
      <div className="mt-3 flex max-w-[760px] flex-col gap-2">
        {hookList.map((h) => (
          <div
            key={h.n}
            className="flex items-center gap-3.5 rounded-lg border border-border bg-card px-4 py-3"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-peach font-display text-[13px] font-bold text-peach-foreground">
              {h.n}
            </span>
            <div className="min-w-0 flex-1 font-medium">{h.text}</div>
            <Button variant="ghost" size="icon" aria-label="Изменить хук">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </Button>
          </div>
        ))}
      </div>

      <h2 className="mt-9 text-[17px]">
        {demo ? "Твои ролики" : "Все ролики"}{" "}
        <span className="font-sans text-sm font-normal text-muted-foreground">· {delivered}</span>
      </h2>
      <div className="mt-3 grid max-w-[760px] grid-cols-3 gap-2.5 sm:grid-cols-5">
        {tiles.map((t, i) => (
          <div
            key={i}
            className="relative aspect-[9/16] overflow-hidden rounded-md"
            style={{ background: t.bg }}
          >
            <div className="absolute inset-x-[8%] bottom-[22%] h-[15%] rounded-sm bg-peach" />
            <span className="absolute left-1.5 top-1.5 rounded-sm bg-ink/80 px-1.5 text-[10px] text-ink-foreground">
              {t.label}
            </span>
            {demo && (
              <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[9px] font-bold uppercase tracking-wider text-white/70">
                Хитрые Reels
              </span>
            )}
          </div>
        ))}
      </div>
      {delivered > shown && (
        <div className="mt-3 text-[13px] text-muted-foreground">
          Показали первые {shown} — остальные {delivered - shown} в скачанном архиве.
        </div>
      )}
    </>
  );
}
