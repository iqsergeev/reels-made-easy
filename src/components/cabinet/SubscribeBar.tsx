import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SUBSCRIPTION_PRICE } from "@/lib/plan";

/**
 * Липкая плашка «Оформить подписку» внизу кабинета — для всех без активной подписки.
 * Живёт внутри <main>: на компьютере прилипает к низу области контента и не заходит
 * на боковое меню; на телефоне стоит над нижней панелью разделов с учётом safe-area.
 * Стоит в потоке страницы, поэтому в самом низу ничего не перекрывает.
 */
export function SubscribeBar({
  aboveTabBar,
  onSubscribe,
}: {
  aboveTabBar: boolean;
  onSubscribe: () => void;
}) {
  return (
    <div
      className={cn(
        "sticky z-40 mt-8 lg:bottom-4",
        aboveTabBar
          ? "bottom-[calc(68px+env(safe-area-inset-bottom))]"
          : "bottom-[calc(8px+env(safe-area-inset-bottom))]",
      )}
    >
      <div
        role="region"
        aria-label="Подписка"
        className="flex items-center gap-3 rounded-xl border border-peach/60 bg-card/95 p-2.5 pl-4 shadow-card backdrop-blur"
      >
        <div className="min-w-0 flex-1 text-sm leading-tight">
          <div className="font-semibold">Полный доступ</div>
          <div className="text-xs text-muted-foreground">
            {SUBSCRIPTION_PRICE}/мес · без водяного знака
          </div>
        </div>
        <Button variant="hero" size="lg" className="shrink-0" onClick={onSubscribe}>
          <Sparkles aria-hidden="true" /> Оформить подписку
        </Button>
      </div>
    </div>
  );
}
