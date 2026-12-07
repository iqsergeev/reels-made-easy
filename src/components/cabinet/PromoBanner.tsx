import { useLang } from "@/lib/i18n";
import { PRICE_DISCOUNT } from "@/lib/price-discount";
import { cn } from "@/lib/utils";
import { useDiscountActive } from "./PriceTag";

/**
 * Плашка скидки над оплатой в фирменном стиле кабинета: серая карточка (токены card/border),
 * справа большой знак «x» из логотипа xReels., цветом текста, кнопка основного цвета темы.
 * Светлая и тёмная тема - одни и те же токены, без ярких цветов.
 * Прячется сам после PRICE_DISCOUNT.endsAt. На телефоне - в столбик, кнопка на всю ширину.
 */
export function PromoBanner({ onGet, className }: { onGet: () => void; className?: string }) {
  const { lang } = useLang();
  const active = useDiscountActive();
  if (!active) return null;
  const l = lang === "en" ? "en" : "ru";
  return (
    <section
      data-testid="promo-banner"
      aria-label={PRICE_DISCOUNT.bannerTitle[l]}
      className={cn("relative isolate overflow-hidden rounded-2xl border border-border bg-card text-card-foreground", className)}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -right-4 -z-10 select-none font-display text-[260px] font-bold leading-none text-foreground/[0.06] sm:-right-2 sm:-top-10 sm:bottom-auto sm:text-[300px]"
      >
        x
      </span>
      <div className="flex min-w-0 flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-7">
        <div className="min-w-0">
          <p className="text-[24px] font-bold leading-[1.1] text-foreground sm:max-w-[420px] sm:text-[30px]">
            {PRICE_DISCOUNT.bannerTitle[l]}
          </p>
          <p className="mt-2 text-[13px] text-muted-foreground sm:text-[14px]">{PRICE_DISCOUNT.note[l]}</p>
        </div>
        <button
          type="button"
          data-testid="promo-banner-button"
          onClick={onGet}
          className="inline-flex h-12 w-full shrink-0 cursor-pointer items-center justify-center rounded-xl bg-primary px-7 text-[15px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 sm:w-auto"
        >
          {PRICE_DISCOUNT.bannerButton[l]}
        </button>
      </div>
    </section>
  );
}
