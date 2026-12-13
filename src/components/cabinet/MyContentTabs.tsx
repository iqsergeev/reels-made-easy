import { CalendarDays, EyeOff, Factory, Film, Image as ImageIcon, Images, LayoutGrid } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import { CONTENT_FILTERS, type ContentFilter } from "@/lib/content-models";

/** Вкладка «Моего контента»: «Производство» (бывший «Цех», 1.437) или фильтр готового контента. */
export type MyContentTab = "production" | ContentFilter;

const ICONS: Record<MyContentTab, typeof LayoutGrid> = {
  production: Factory,
  all: LayoutGrid,
  images: ImageIcon,
  carousels: Images,
  videos: Film,
  hidden: EyeOff,
};

/**
 * Шапка «Моего контента»: заголовок, кнопка «Медиаплан» и вкладки
 * Производство / Все / Картинки / Карусели / Видео / Скрытые.
 * Одна и та же шапка и над производством, и над готовым контентом - переход между вкладками не меняет вид.
 */
export function MyContentHeader({
  active: activeTab,
  activeFilter,
  onPick,
  counts,
  onOpenMediaplan,
}: {
  active: MyContentTab;
  /** Внутри готового контента выбранный фильтр важнее «active». */
  activeFilter?: ContentFilter | undefined;
  onPick: (tab: MyContentTab) => void;
  counts?: Partial<Record<ContentFilter, number>>;
  onOpenMediaplan?: (() => void) | undefined;
}) {
  const t = useT();
  const c = t.myContent;
  const active: MyContentTab = activeTab === "production" ? "production" : (activeFilter ?? activeTab);
  const tabs: readonly MyContentTab[] = ["production", ...CONTENT_FILTERS];
  return (
    <div className="w-full min-w-0" data-testid="my-content-header">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-[32px] leading-tight max-lg:text-[22px]">{c.title}</h1>
        {onOpenMediaplan && (
          <button
            type="button"
            onClick={onOpenMediaplan}
            className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold hover:border-foreground/40"
            data-testid="library-open-mediaplan"
          >
            <CalendarDays className="size-4" aria-hidden="true" /> {t.library.openMediaplan}
          </button>
        )}
      </div>
      <div
        role="tablist"
        aria-label={c.filtersAria}
        className="-mx-1 mt-4 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] max-lg:mt-3 max-lg:gap-2"
        data-testid="content-filters"
      >
        {tabs.map((f) => {
          const Icon = ICONS[f];
          const selected = active === f;
          const count = f === "production" ? 0 : (counts?.[f] ?? 0);
          return (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={selected}
              data-testid={"content-tab-" + f}
              onClick={() => onPick(f)}
              className={cn(
                "inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold transition-colors",
                "max-lg:h-8 max-lg:min-h-8 max-lg:gap-1 max-lg:rounded-[8px] max-lg:border-transparent max-lg:px-2 max-lg:font-normal",
                selected ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:border-foreground/40",
                selected ? "max-lg:bg-white/10 max-lg:text-foreground" : "max-lg:bg-transparent max-lg:text-muted-foreground",
              )}
            >
              <Icon className="hidden size-4 shrink-0 max-lg:block" aria-hidden="true" />
              {f === "production" ? c.production : c.filters[f]}
              {count > 0 ? <span className={cn("text-[12px]", selected ? "text-background/70" : "text-muted-foreground")}>{count}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
