import { CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { ContentFilter } from "@/lib/content-models";

/** Вкладка «Моего контента»: «Производство» (бывший «Цех», 1.437) или фильтр готового контента. */
export type MyContentTab = "production" | ContentFilter;

/** Порядок фильтров готового контента (вариант 1, 1.438): Все / Видео / Картинки / Карусели / Скрытые. */
export const READY_FILTERS: readonly ContentFilter[] = ["all", "videos", "images", "carousels", "hidden"];

/**
 * Шапка «Моего контента» (1.438, вариант 1): заголовок, кнопка «Медиаплан» и две пилюли
 * «Производство | Готовый контент» со счётчиком. Внутри готового контента ниже - фильтры
 * Все / Видео / Картинки / Карусели / Скрытые.
 */
export function MyContentHeader({
  active: activeTab,
  activeFilter,
  onPick,
  counts,
  readyCount,
  onOpenMediaplan,
}: {
  active: MyContentTab;
  /** Внутри готового контента выбранный фильтр важнее «active». */
  activeFilter?: ContentFilter | undefined;
  onPick: (tab: MyContentTab) => void;
  counts?: Partial<Record<ContentFilter, number>>;
  /** Счётчик на пилюле «Готовый контент»; по умолчанию - counts.all. */
  readyCount?: number | undefined;
  onOpenMediaplan?: (() => void) | undefined;
}) {
  const t = useT();
  const c = t.myContent;
  const production = activeTab === "production";
  const filter: ContentFilter = production ? "all" : (activeFilter ?? (activeTab as ContentFilter));
  const ready = readyCount ?? counts?.all ?? 0;
  const pill = (selected: boolean) =>
    cn(
      "inline-flex h-10 min-w-0 shrink cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 text-[14px] font-semibold transition-colors lg:px-5",
      selected ? "bg-foreground text-background" : "bg-muted text-foreground hover:bg-muted/70",
    );
  return (
    <div className="w-full min-w-0" data-testid="my-content-header">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-[32px] leading-tight max-lg:text-[22px]">{c.title}</h1>
        {onOpenMediaplan && (
          <button
            type="button"
            onClick={onOpenMediaplan}
            aria-label={t.library.openMediaplan}
            title={t.library.openMediaplan}
            className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border px-4 text-[14px] font-semibold hover:border-foreground/40 max-lg:size-10 max-lg:justify-center max-lg:px-0"
            data-testid="library-open-mediaplan"
          >
            <CalendarDays className="size-4" aria-hidden="true" />
            <span className="max-lg:hidden">{t.library.openMediaplan}</span>
          </button>
        )}
      </div>
      <div role="tablist" aria-label={c.sectionAria} className="mt-4 flex w-full min-w-0 gap-2 max-lg:mt-3" data-testid="content-pills">
        <button
          type="button"
          role="tab"
          aria-selected={production}
          data-testid="content-tab-production"
          onClick={() => onPick("production")}
          className={pill(production)}
        >
          {c.production}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!production}
          data-testid="content-tab-ready"
          onClick={() => onPick("all")}
          className={pill(!production)}
        >
          <span className="truncate">{c.readyTab}</span>
          {ready > 0 ? (
            <span
              className={cn(
                "shrink-0 rounded-full px-1.5 text-[12px] leading-5",
                production ? "bg-background text-foreground" : "bg-background/20 text-background",
              )}
              data-testid="content-ready-count"
            >
              {ready}
            </span>
          ) : null}
        </button>
      </div>
      {!production && (
        <div
          role="tablist"
          aria-label={c.filtersAria}
          className="-mx-1 mt-3 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          data-testid="content-filters"
        >
          {READY_FILTERS.map((f) => {
            const selected = filter === f;
            const count = counts?.[f] ?? 0;
            return (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={selected}
                data-testid={"content-tab-" + f}
                onClick={() => onPick(f)}
                className={cn(
                  "inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-3 text-[13px] font-semibold transition-colors",
                  selected ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:border-foreground/40",
                )}
              >
                {c.filters[f]}
                {count > 0 ? <span className={cn("text-[12px]", selected ? "text-background/70" : "text-muted-foreground")}>{count}</span> : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
