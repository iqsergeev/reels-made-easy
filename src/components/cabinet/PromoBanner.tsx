import { useLang } from "@/lib/i18n";
import { PRICE_DISCOUNT } from "@/lib/price-discount";
import { cn } from "@/lib/utils";
import { useDiscountActive } from "./PriceTag";

/**
 * Промо-баннер скидки над оплатой: тёмная карточка, справа тёплый жёлтый градиент
 * и большой знак «x» на фоне, слева крупный заголовок, внизу срок, справа жёлтая кнопка.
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
      className={cn("relative isolate overflow-hidden rounded-2xl bg-[#111111] text-white", className)}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 -z-10 w-full sm:w-[62%]"
        style={{
          background:
            "radial-gradient(90% 130% at 100% 50%, rgba(255,240,77,0.62) 0%, rgba(214,190,40,0.30) 42%, rgba(17,17,17,0) 78%)",
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-16 -right-4 -z-10 select-none font-display text-[260px] font-bold leading-none text-white/[0.16] sm:-right-2 sm:-top-10 sm:bottom-auto sm:text-[300px]"
      >
        x
      </span>
      <div className="flex min-w-0 flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-7">
        <div className="min-w-0">
          <p className="text-[26px] font-bold leading-[1.1] text-white sm:max-w-[420px] sm:text-[32px]">
            {PRICE_DISCOUNT.bannerTitle[l]}
          </p>
          <p className="mt-2 text-[13px] text-white/60 sm:text-[14px]">{PRICE_DISCOUNT.note[l]}</p>
        </div>
        <button
          type="button"
          data-testid="promo-banner-button"
          onClick={onGet}
          className="inline-flex h-12 w-full shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#FFF04D] px-7 text-[15px] font-semibold text-black transition-opacity hover:opacity-90 sm:w-auto"
        >
          {PRICE_DISCOUNT.bannerButton[l]}
        </button>
      </div>
    </section>
  );
}
