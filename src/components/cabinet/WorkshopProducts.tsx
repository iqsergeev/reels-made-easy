import { Film, GalleryHorizontal, Lock, Scissors, Sparkles, TrendingUp, UserRound, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { WORKSHOP_PRODUCTS, isWorkshopProductActive, type WorkshopProduct } from "@/lib/workshop-products";

const ICONS: Record<WorkshopProduct, LucideIcon> = {
  backing: Film,
  expert: UserRound,
  cuts: Scissors,
  trend: TrendingUp,
  neural: Sparkles,
  carousels: GalleryHorizontal,
};

/**
 * Верх «Цеха»: заголовок «Цех», под ним название активного раздела и строка вкладок-чипов с иконками.
 * Активная - серая пилюля, закрытые - приглушённые с замком, не открываются, по нажатию - подсказка «Скоро».
 * На компьютере ряд помещается целиком, на телефоне прокручивается внутри себя, страница не уезжает.
 */
export function WorkshopProductSwitcher({
  value,
  waiting = {},
}: {
  value: WorkshopProduct;
  /** Сколько собранных этим продуктом роликов ждут проверки. */
  waiting?: Partial<Record<WorkshopProduct, number>>;
}) {
  const t = useT();
  const p = t.workshopProducts;
  const lockedToast = () => toast(p.lockedToast, { id: "workshop-product-locked" });
  return (
    <section className="mb-6 min-w-0 max-w-full" aria-labelledby="workshop-products-title" data-testid="workshop-product-switcher">
      <h2 id="workshop-products-title" className="text-center text-[22px] font-bold leading-tight sm:text-[26px]">
        {p.title}
      </h2>
      <p className="mt-1 text-center text-[15px] font-medium leading-tight text-muted-foreground sm:text-[16px]" data-testid="workshop-section-name">
        {p.names[value]}
      </p>
      <nav
        aria-label={p.aria}
        className="mt-3 flex min-w-0 max-w-full justify-start overflow-x-auto overscroll-x-contain pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:justify-center [&::-webkit-scrollbar]:hidden"
        data-testid="workshop-chips"
      >
        <ul className="mx-auto flex w-max min-w-0 items-center gap-1.5 px-1">
          {WORKSHOP_PRODUCTS.map((product) => {
            const Icon = ICONS[product];
            const active = isWorkshopProductActive(product);
            const selected = product === value;
            const count = waiting[product] ?? 0;
            return (
              <li key={product} className="shrink-0">
                <button
                  type="button"
                  data-testid={`workshop-chip-${product}`}
                  data-locked={active ? undefined : "true"}
                  aria-current={selected ? "page" : undefined}
                  aria-disabled={active ? undefined : true}
                  aria-label={active ? p.names[product] : p.lockedAria(p.names[product])}
                  onClick={() => {
                    if (!active) lockedToast();
                  }}
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors",
                    selected
                      ? "bg-muted text-foreground"
                      : active
                        ? "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                        : "cursor-not-allowed text-muted-foreground/70",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {p.short[product]}
                  {!active && <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                  {active && count > 0 && (
                    <span
                      className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
                      data-testid={`workshop-product-waiting-${product}`}
                    >
                      {p.waiting(count)}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </section>
  );
}
