import { FREE_LIMITS } from "@/lib/demo-limit";
import { remainingBackingsLabel } from "./OkiFreeStart";
import { OkiSalesCard } from "./OkiSalesCard";

export function FreeBackingCounter({
  remaining,
  onOpenPlan,
}: {
  remaining: number;
  onOpenPlan?: (() => void) | undefined;
}) {
  const left = Math.max(0, remaining);
  return (
    <div className="mb-3 space-y-2" data-testid="free-backing-counter">
      <p className="inline-flex rounded-full bg-[var(--pill)] px-3 py-1 text-[13px] font-medium text-foreground">
        {remainingBackingsLabel(left)}
      </p>
      {left <= 0 && onOpenPlan ? (
        <OkiSalesCard point="limit" onOpenSubscription={onOpenPlan} />
      ) : null}
      <p className="sr-only">
        Бесплатно доступно {FREE_LIMITS.backings} подложек, на каждую один хук, и {FREE_LIMITS.expressQuestions} вопросов экспресс-распаковки.
      </p>
    </div>
  );
}

export function BasicUpgradeHint() {
  return (
    <p
      className="mt-3 rounded-xl border border-border bg-[var(--pill)] px-3 py-2 text-[13px] leading-snug text-foreground"
      data-testid="basic-upgrade-hint"
    >
      В полном пакете за 4 990 ₽ открываются остальные форматы создания в чате OKI: картинки, карусели, видео с нейросетями и экспертные ролики.
    </p>
  );
}
