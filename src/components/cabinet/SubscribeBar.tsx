import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { subscriptionPrice } from "@/lib/plan";
import { useLang } from "@/lib/i18n";
import { useT } from "@/lib/cabinet-i18n";
import { OldPriceInline } from "./PriceTag";

/**
 * Плашка «Оформить подписку» для всех без активной подписки. Контент она не перекрывает:
 * - "docked" (по умолчанию): кабинет ставит её вне прокручиваемого <main>, отдельной строкой
 *   колонки прямо над полем «Напиши тут» - без зазора и без наезда на карточки. Высота
 *   колонки идёт по visualViewport, поэтому с клавиатурой iPhone она тоже остаётся над ней;
 * - "inline": обычный блок в потоке страницы (например, вместо кнопки сборки в «Охватных»).
 */
export function SubscribeBar({
  placement = "docked",
  onSubscribe,
  stickyCta = false,
}: {
  placement?: "docked" | "inline";
  onSubscribe: () => void;
  /** Плашка стоит вместо липкой кнопки раздела: общая плашка кабинета тогда прячется. */
  stickyCta?: boolean;
}) {
  const { lang } = useLang();
  const t = useT();
  return (
    <div
      data-placement={placement}
      className={cn("relative min-w-0 w-full max-w-full", placement === "inline" && "mt-8")}
      {...(stickyCta ? { "data-sticky-cta": "" } : {})}
    >
      <div
        role="region"
        aria-label={t.subscribeBar.aria}
        className={cn(
          "flex w-full min-w-0 max-w-full items-center gap-3 border-peach/60 bg-card/95 backdrop-blur md:p-2.5 md:pl-4",
          "rounded-xl border p-2 pl-3 shadow-card md:pl-4",
        )}
      >
        {/* На телефоне — только кнопка: текст не помещается рядом и съедает высоту над панелью. */}
        <div className="hidden min-w-0 flex-1 text-sm leading-tight md:block">
          <div className="font-semibold">{t.subscribeBar.title}</div>
          <div className="text-xs text-muted-foreground">
            <span className="whitespace-nowrap">
              <OldPriceInline price={subscriptionPrice(lang)} />
              {subscriptionPrice(lang)}
              {t.subscribeBar.perMonth}
            </span>{" "}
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
