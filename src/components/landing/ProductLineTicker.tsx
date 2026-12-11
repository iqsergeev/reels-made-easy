import { PRODUCT_LINE, PRODUCT_LINE_SOON, type ProductLineItem } from "@/lib/product-line";

/**
 * Бегущая строка продуктовой линейки xReels на главной (блок «Галерея»).
 * Список берётся из src/lib/product-line.ts.
 * Лента - две одинаковые половины, каждая повторяет список REPEAT раз, чтобы половина была шире экрана
 * при любой длине списка. Анимация сдвигает ленту ровно на половину (translateX(-50%)), поэтому цикл без скачка.
 */
const REPEAT = 3;

export function ProductLineTicker({
  lang,
  items = PRODUCT_LINE,
}: {
  lang: "ru" | "en";
  items?: readonly ProductLineItem[];
}) {
  const half = (hidden: boolean) => (
    <div className="product-ticker-half flex shrink-0 items-center" aria-hidden={hidden ? "true" : undefined}>
      {Array.from({ length: REPEAT }).flatMap((_, r) =>
        items.map((item) => (
          <span key={`${r}-${item.id}`} className="product-ticker-item inline-flex items-center gap-2 whitespace-nowrap">
            <span className={item.soon ? "text-ink-foreground/60" : undefined}>{item[lang]}</span>
            {item.soon && (
              <span className="rounded-full border border-ink-foreground/30 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-foreground/70">
                {PRODUCT_LINE_SOON[lang]}
              </span>
            )}
            <span aria-hidden="true" className="ml-8 text-ink-foreground/50">
              /
            </span>
            <span aria-hidden="true" className="mr-8" />
          </span>
        )),
      )}
    </div>
  );
  return (
    <div
      className="product-ticker relative -mx-5 mt-6 overflow-hidden border-y border-peach/40 bg-ink py-4 font-display text-sm text-ink-foreground"
      data-testid="product-line-ticker"
    >
      <div
        className="product-ticker-track flex w-max animate-marquee"
        // Скорость постоянная при любой длине списка: примерно 4,5 с на продукт (половина ленты - REPEAT копий списка).
        style={{ animationDuration: `${Math.max(28, Math.round(items.length * REPEAT * 4.5))}s` }}
      >
        {half(false)}
        {half(true)}
      </div>
    </div>
  );
}
