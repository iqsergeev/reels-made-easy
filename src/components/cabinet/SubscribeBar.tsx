import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { subscriptionPrice } from "@/lib/plan";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";

/**
 * Липкая плашка «Оформить подписку» внизу кабинета — для всех без активной подписки.
 * Живёт внутри <main>: на компьютере прилипает к низу области контента и не заходит
 * на боковое меню; на телефоне прижата вплотную к нижней панели разделов (без зазора,
 * с учётом safe-area) и тянется на всю ширину экрана.
 * На телефоне main даёт запас снизу (pb), поэтому плашка не перекрывает конец контента.
 */
export function SubscribeBar({
  aboveTabBar,
  onSubscribe,
  stickyCta = false,
}: {
  aboveTabBar: boolean;
  onSubscribe: () => void;
  /** Плашка стоит вместо липкой кнопки раздела: общая плашка кабинета тогда прячется. */
  stickyCta?: boolean;
}) {
  const { lang } = useLang();
  const t = useT();
  return (
    <div
      className={cn(
        "z-40 min-w-0",
        aboveTabBar
          ? // Телефон: fixed у нижнего края во всю ширину экрана (нижней панели разделов больше нет) -
            // без зазора, даже когда контента мало. Компьютер: как раньше, sticky у низа контента.
            "fixed inset-x-0 bottom-0 w-full pb-[env(safe-area-inset-bottom)] lg:sticky lg:pb-0 lg:inset-x-auto lg:bottom-4 lg:mt-8 lg:max-w-full"
          : "sticky mt-8 w-full max-w-full bottom-[calc(8px+env(safe-area-inset-bottom))] lg:bottom-4",
      )}
      {...(stickyCta ? { "data-sticky-cta": "" } : {})}
    >
      <div
        role="region"
        aria-label={t.subscribeBar.aria}
        className={cn(
          "flex w-full min-w-0 max-w-full items-center gap-3 border-peach/60 bg-card/95 backdrop-blur md:p-2.5 md:pl-4",
          aboveTabBar
            ? "rounded-none border-t px-3 py-2 lg:rounded-xl lg:border lg:p-2.5 lg:pl-4 lg:shadow-card"
            : "rounded-xl border p-1.5 shadow-card",
        )}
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
          className="h-auto min-h-10 w-full min-w-0 max-w-full px-3 py-2 text-[12px] leading-tight min-[390px]:text-[13px] tracking-tight whitespace-normal sm:px-4 sm:text-sm md:h-10 md:w-auto md:shrink-0 md:px-8 md:py-0 md:text-sm md:tracking-normal md:whitespace-nowrap"
          onClick={onSubscribe}
        >
          <Sparkles aria-hidden="true" />
          <span className="min-w-0 text-center">
            {t.subscribeBar.button}
            {/* Цена не рвётся («₽/мес» не уезжает на вторую строку): на 375px вся надпись в одну строку. */}
            <span className="whitespace-nowrap md:hidden">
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
