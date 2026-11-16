import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { subscriptionPrice } from "@/lib/plan";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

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
  const { lang } = useLang();
  const t = useT();
  return (
    <div
      className={cn(
        "sticky z-40 mt-8 w-full min-w-0 max-w-full lg:bottom-4",
        aboveTabBar
          ? "bottom-[calc(68px+env(safe-area-inset-bottom))]"
          : "bottom-[calc(8px+env(safe-area-inset-bottom))]",
      )}
    >
      <div
        role="region"
        aria-label={t.subscribeBar.aria}
        className="flex w-full min-w-0 max-w-full items-center gap-3 rounded-xl border border-peach/60 bg-card/95 p-1.5 shadow-card backdrop-blur md:p-2.5 md:pl-4"
      >
        {/* На телефоне — только кнопка: текст не помещается рядом и съедает высоту над панелью. */}
        <div className="hidden min-w-0 flex-1 text-sm leading-tight md:block">
          <div className="font-semibold">{t.subscribeBar.title}</div>
          <div className="text-xs text-muted-foreground">
            <span className="whitespace-nowrap">
              {subscriptionPrice(lang)}
              {t.subscribeBar.perMonth}
            </span>{" "}
            · {t.subscribeBar.noWatermark}
          </div>
        </div>
        <Button
          variant="hero"
          size="lg"
          className="h-auto min-h-10 w-full min-w-0 max-w-full px-3 py-2 text-[13px] leading-tight tracking-tight whitespace-normal sm:px-4 sm:text-sm md:h-10 md:w-auto md:shrink-0 md:px-8 md:py-0 md:text-sm md:tracking-normal md:whitespace-nowrap"
          onClick={onSubscribe}
        >
          <Sparkles aria-hidden="true" />
          <span className="min-w-0 text-center">
            {t.subscribeBar.button}
            <span className="md:hidden">
              {" ·\u00A0"}
              {subscriptionPrice(lang).replaceAll(" ", "\u00A0")}
              {t.subscribeBar.perMonth}
            </span>
          </span>
        </Button>
      </div>
    </div>
  );
}
