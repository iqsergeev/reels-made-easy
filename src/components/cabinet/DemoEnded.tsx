import { OkiFreeStart } from "./OkiFreeStart";

/**
 * Вместо жёсткой оплаты: тёплый старт OKI. Когда бесплатные подложки кончились,
 * та же карточка показывает упор в лимит.
 */
export function DemoPaywall({
  onOpenPlan,
  remaining = 0,
}: {
  onOpenPlan: () => void;
  remaining?: number;
}) {
  return <OkiFreeStart remaining={remaining} onOpenPlan={onOpenPlan} />;
}
