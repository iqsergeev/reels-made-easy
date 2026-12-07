import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useLang } from "@/lib/i18n";
import { PRICE_DISCOUNT, discountBadge, isDiscountActive, oldPrice } from "@/lib/price-discount";

/** Скидка ещё действует. После endsAt сама выключается (таймер на оставшееся время, не дольше 20 суток). */
export function useDiscountActive(): boolean {
  const [active, setActive] = useState(() => isDiscountActive());
  useEffect(() => {
    const left = Date.parse(PRICE_DISCOUNT.endsAt) - Date.now();
    setActive(left >= 0);
    if (left < 0) return;
    const id = window.setTimeout(() => setActive(isDiscountActive()), Math.min(left + 1000, 20 * 24 * 3600 * 1000));
    return () => window.clearTimeout(id);
  }, []);
  return active;
}

/** Бейдж «скидка 50%» в фирменном жёлтом. */
export function DiscountBadge({ className }: { className?: string }) {
  const { lang } = useLang();
  return (
    <span
      data-testid="discount-badge"
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border border-border bg-muted px-2.5 py-0.5 text-[12px] font-semibold leading-5 text-foreground",
        className,
      )}
    >
      {discountBadge(lang)}
    </span>
  );
}

/**
 * Цена подписки перед оплатой: серая зачёркнутая «старая» цена, текущая крупно, бейдж скидки
 * и срок. Сумма к оплате не меняется - здесь только показ.
 */
export function PriceTag({
  price,
  suffix,
  size = "lg",
  className,
}: {
  /** Текущая (реальная) цена, как в платёжке. */
  price: string;
  suffix?: ReactNode;
  size?: "lg" | "sm";
  className?: string;
}) {
  const { lang } = useLang();
  const active = useDiscountActive();
  const nb = (s: string) => s.replace(/ /g, "\u00a0");
  const big = size === "lg";
  return (
    <div className={cn("min-w-0", className)} data-testid="price-tag" data-discount={active ? "on" : "off"}>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
        {active && (
          <del
            data-testid="price-old"
            className={cn("font-display font-medium text-muted-foreground", big ? "text-[20px]" : "text-[13px]")}
            aria-label={lang === "en" ? "Old price" : "Старая цена"}
          >
            {nb(oldPrice(price))}
          </del>
        )}
        <span
          data-testid="price-now"
          className={cn("font-display font-bold", big ? "text-[34px] leading-tight" : "text-[15px]")}
        >
          {nb(price)}
        </span>
        {suffix ? (
          <span className={cn("font-sans font-medium text-muted-foreground", big ? "text-[15px]" : "text-[13px]")}>
            {suffix}
          </span>
        ) : null}
      </div>
      {active && (
        <div className={cn("mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1")}>
          <DiscountBadge />
          <span data-testid="price-note" className="text-[13px] text-muted-foreground">
            {PRICE_DISCOUNT.note[lang === "en" ? "en" : "ru"]}
          </span>
        </div>
      )}
    </div>
  );
}

/** Маленькая зачёркнутая «старая» цена перед текущей (в тесных местах: плашка, карточка лимита). */
export function OldPriceInline({ price, className }: { price: string; className?: string }) {
  const active = useDiscountActive();
  const { lang } = useLang();
  if (!active) return null;
  return (
    <>
      <del
        data-testid="price-old-inline"
        aria-label={lang === "en" ? "Old price" : "Старая цена"}
        className={cn("font-medium text-muted-foreground", className)}
      >
        {oldPrice(price).replace(/ /g, "\u00a0")}
      </del>{" "}
    </>
  );
}
