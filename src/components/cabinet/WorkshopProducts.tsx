import { ChevronDown, ChevronLeft, Film, Lock, Scissors, Sparkles, TrendingUp, UserRound, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WORKSHOP_PRODUCTS, isWorkshopProductActive, type WorkshopProduct } from "@/lib/workshop-products";

const ICONS: Record<WorkshopProduct, LucideIcon> = {
  backing: Film,
  expert: UserRound,
  cuts: Scissors,
  trend: TrendingUp,
  neural: Sparkles,
};

function useLockedToast() {
  const t = useT();
  return () => toast(t.workshopProducts.lockedToast, { id: "workshop-product-locked" });
}

/**
 * Вход в «Цех»: сетка продуктов (на телефоне - список). Открытый продукт - карточка-кнопка,
 * закрытые видны серыми с замком и «Скоро»: нажатие только показывает подсказку.
 */
export function WorkshopProductGrid({
  onOpen,
  last = null,
  waiting = {},
}: {
  onOpen: (product: WorkshopProduct) => void;
  /** Сколько собранных этим продуктом роликов ждут проверки. */
  waiting?: Partial<Record<WorkshopProduct, number>>;
  /** Последний открытый продукт - выделяем рамкой. */
  last?: WorkshopProduct | null;
}) {
  const t = useT();
  const p = t.workshopProducts;
  const lockedToast = useLockedToast();
  return (
    <section className="mb-8 min-w-0 max-w-[1100px]" aria-labelledby="workshop-products-title" data-testid="workshop-products">
      <h2 id="workshop-products-title" className="text-[24px] leading-tight sm:text-[28px]">
        {p.title}
      </h2>
      <p className="mt-1 max-w-[640px] text-sm text-muted-foreground">{p.subtitle}</p>
      <ul className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2" aria-label={p.aria}>
        {WORKSHOP_PRODUCTS.map((product) => {
          const Icon = ICONS[product];
          const active = isWorkshopProductActive(product);
          const name = p.names[product];
          return (
            <li key={product} className="min-w-0">
              <button
                type="button"
                data-testid={`workshop-product-${product}`}
                data-locked={active ? undefined : "true"}
                aria-disabled={active ? undefined : true}
                aria-label={active ? undefined : p.lockedAria(name)}
                onClick={() => (active ? onOpen(product) : lockedToast())}
                className={cn(
                  "flex h-full w-full min-w-0 items-start gap-3 rounded-2xl border p-4 text-left transition-colors",
                  active
                    ? cn(
                        "bg-card hover:border-foreground",
                        last === product ? "border-2 border-foreground" : "border-border",
                      )
                    : "cursor-not-allowed border-border bg-muted/40 text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                    active ? "bg-accent text-foreground" : "bg-muted text-muted-foreground",
                  )}
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={cn("min-w-0 break-words font-semibold", active ? "text-foreground" : "")}>{name}</span>
                    {!active && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        {p.soon}
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block break-words text-sm text-muted-foreground">{p.descriptions[product]}</span>
                  {active && (waiting[product] ?? 0) > 0 && (
                    <span
                      className="mt-2 inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-[12px] font-semibold text-amber-900"
                      data-testid={`workshop-product-waiting-${product}`}
                    >
                      {p.waiting(waiting[product] ?? 0)}
                    </span>
                  )}
                  {active && <span className="mt-2 block text-[13px] font-semibold text-foreground">{p.open} →</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * Переключатель внутри продукта: «Все продукты» ведёт к сетке.
 * На компьютере - чипсы, на телефоне - выпадающий список. Закрытые продукты с замком и недоступны.
 */
export function WorkshopProductSwitcher({
  value,
  onChange,
  onAll,
}: {
  value: WorkshopProduct;
  onChange: (product: WorkshopProduct) => void;
  onAll: () => void;
}) {
  const t = useT();
  const p = t.workshopProducts;
  const lockedToast = useLockedToast();
  return (
    <nav className="mb-4 flex min-w-0 flex-wrap items-center gap-2" aria-label={p.aria} data-testid="workshop-product-switcher">
      <button
        type="button"
        onClick={onAll}
        data-testid="workshop-all-products"
        className="inline-flex min-h-9 items-center gap-1 rounded-full pr-2 text-sm font-semibold text-foreground hover:underline"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        {p.all}
      </button>

      {/* Компьютер: чипсы. */}
      <div className="hidden min-w-0 flex-wrap items-center gap-2 sm:flex">
        {WORKSHOP_PRODUCTS.map((product) => {
          const active = isWorkshopProductActive(product);
          const selected = product === value;
          return (
            <button
              key={product}
              type="button"
              data-testid={`workshop-chip-${product}`}
              aria-pressed={active ? selected : undefined}
              aria-disabled={active ? undefined : true}
              aria-label={active ? undefined : p.lockedAria(p.names[product])}
              onClick={() => (active ? onChange(product) : lockedToast())}
              className={cn(
                "inline-flex min-h-8 items-center gap-1 rounded-full px-3 text-[13px] font-semibold transition-colors",
                selected
                  ? "bg-foreground text-background"
                  : active
                    ? "bg-muted text-foreground hover:bg-accent"
                    : "cursor-not-allowed bg-muted/50 text-muted-foreground",
              )}
            >
              {!active && <Lock className="h-3 w-3" aria-hidden="true" />}
              {p.short[product]}
            </button>
          );
        })}
      </div>

      {/* Телефон: выпадающий список. */}
      <div className="min-w-0 sm:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              data-testid="workshop-product-dropdown"
              aria-label={`${p.switcherLabel}: ${p.names[value]}`}
              className="inline-flex min-h-9 max-w-full items-center gap-1 rounded-full bg-foreground px-3 text-[13px] font-semibold text-background"
            >
              <span className="truncate">{p.names[value]}</span>
              <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-[calc(100vw-32px)]">
            {WORKSHOP_PRODUCTS.map((product) => {
              const active = isWorkshopProductActive(product);
              return (
                <DropdownMenuItem
                  key={product}
                  disabled={!active}
                  data-testid={`workshop-option-${product}`}
                  onSelect={() => active && onChange(product)}
                  className={cn("gap-2", product === value && "font-semibold")}
                >
                  {!active && <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">{p.names[product]}</span>
                  {!active && <span className="text-[11px] text-muted-foreground">{p.soon}</span>}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
