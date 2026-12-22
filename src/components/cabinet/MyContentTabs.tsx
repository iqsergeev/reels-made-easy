import { CalendarDays, Film, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/cabinet-i18n";
import type { ContentFilter } from "@/lib/content-models";

/** Вкладка «Моего контента»: «Производство» (бывший «Цех», 1.437) или фильтр готового контента. */
export type MyContentTab = "production" | "overlays" | "templates" | ContentFilter;

/** Порядок фильтров готового контента (вариант 1, 1.438): Все / Видео / Картинки / Карусели / Скрытые. */
export const READY_FILTERS: readonly ContentFilter[] = ["videos", "images", "carousels", "all", "hidden"];

/**
 * Шапка «Моего контента» (1.438, вариант 1): заголовок, кнопка «Медиаплан» и две пилюли
 * «Производство | Готовый контент» со счётчиком. Внутри готового контента ниже - один ряд фильтров
 * Все / Видео / Картинки / Карусели / Скрытые + чип «Готово к выходу».
 */
export function MyContentHeader({
  active: activeTab,
  activeFilter,
  onPick,
  counts,
  readyCount,
  onOpenMediaplan,
  readyOnly,
  onToggleReadyOnly,
  readyOnlyCount,
  onCreate,
  templatesPending = 0,
  onOpenStitchSubtitles,
}: {
  /** Сколько шаблонов сообщества ждут модерации (только у админа). */
  templatesPending?: number | undefined;
  active: MyContentTab;
  /** Внутри готового контента выбранный фильтр важнее «active». */
  activeFilter?: ContentFilter | undefined;
  onPick: (tab: MyContentTab) => void;
  counts?: Partial<Record<ContentFilter, number>>;
  /** Счётчик на пилюле «Готовый контент»; по умолчанию - counts.all. */
  readyCount?: number | undefined;
  onOpenMediaplan?: (() => void) | undefined;
  /** Фильтр «Готово к выходу» в том же ряду. */
  readyOnly?: boolean | undefined;
  onToggleReadyOnly?: (() => void) | undefined;
  readyOnlyCount?: number | undefined;
  /** Кнопка «Создать» справа в ряду фильтров. */
  onCreate?: (() => void) | undefined;
  /** Кнопка «Склеить и добавить субтитры» рядом с шапкой. */
  onOpenStitchSubtitles?: (() => void) | undefined;
}) {
  const t = useT();
  const c = t.myContent;
  const production = activeTab === "production";
  const overlaysActive = activeTab === "overlays";
  const templatesActive = activeTab === "templates";
  const filter: ContentFilter | null = production || overlaysActive || templatesActive ? null : (activeFilter ?? (activeTab as ContentFilter));
  void readyCount;
  return (
    <div className="w-full min-w-0" data-testid="my-content-header">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-[32px] leading-tight max-lg:text-[22px]">{production ? c.production : c.readyTab}</h1>
        <div className="flex shrink-0 items-center gap-2">
          {!production && onOpenStitchSubtitles ? (
            <button
              type="button"
              onClick={onOpenStitchSubtitles}
              data-testid="my-content-stitch-subtitles"
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-[var(--pill)] px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-muted max-sm:px-3"
            >
              <Film className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Склеить и добавить субтитры</span>
            </button>
          ) : null}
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
      </div>
      {!production && (
        <div
          role="tablist"
          aria-label={c.filtersAria}
          className="-mx-1 mt-4 flex max-w-full items-center gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          data-testid="content-filters"
        >
          {(["videos", "images", "carousels"] as const).map((f) => {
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
                  "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors",
                  selected
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-foreground hover:border-foreground/40",
                )}
              >
                {c.filters[f]}
                {count > 0 ? (
                  <span className={cn("text-[12px] font-medium", selected ? "text-background/70" : "text-muted-foreground")}>
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}


          <button
            type="button"
            role="tab"
            aria-selected={templatesActive}
            data-testid="content-tab-templates"
            onClick={() => onPick("templates")}
            className={cn(
              "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors",
              templatesActive
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground hover:border-foreground/40",
            )}
          >
            {String(t.locale).startsWith("en") ? "Templates" : "Шаблоны"}
            {templatesPending > 0 ? (
              <span
                data-testid="content-tab-templates-pending"
                aria-label={String(t.locale).startsWith("en") ? "Pending moderation" : "На модерации"}
                className={cn(
                  "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold",
                  templatesActive ? "bg-background text-foreground" : "bg-foreground text-background",
                )}
              >
                {templatesPending}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={overlaysActive}
            data-testid="content-tab-overlays"
            onClick={() => onPick("overlays")}
            className={cn(
              "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors",
              overlaysActive
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-foreground hover:border-foreground/40",
            )}
          >
            {c.overlaysTab}
          </button>

          {((f: ContentFilter) => {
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
                  "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors",
                  selected
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-foreground hover:border-foreground/40",
                )}
              >
                {c.filters[f]}
                {count > 0 ? (
                  <span className={cn("text-[12px] font-medium", selected ? "text-background/70" : "text-muted-foreground")}>
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })("all")}
          {((f: ContentFilter) => {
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
                  "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors",
                  selected
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-foreground hover:border-foreground/40",
                )}
              >
                {c.filters[f]}
                {count > 0 ? (
                  <span className={cn("text-[12px] font-medium", selected ? "text-background/70" : "text-muted-foreground")}>
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })("hidden")}

          {onToggleReadyOnly && !overlaysActive && filter !== "hidden" && (
            <button
              type="button"
              aria-pressed={Boolean(readyOnly)}
              data-testid="content-filter-ready-only"
              onClick={onToggleReadyOnly}
              className={cn(
                "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors sm:ml-auto",
                readyOnly
                  ? "border-foreground/40 bg-[var(--pill)] text-foreground"
                  : "border-border bg-[var(--pill)] text-foreground hover:border-foreground/40",
              )}
            >
              <span className="size-1.5 shrink-0 rounded-full bg-foreground" aria-hidden="true" />
              {c.readyToPublish}
              {readyOnlyCount !== undefined && readyOnlyCount > 0 ? (
                <span className={cn("text-[12px] font-medium", readyOnly ? "text-foreground/80" : "text-muted-foreground")}>
                  {readyOnlyCount}
                </span>
              ) : null}
            </button>
          )}

          {onCreate && (
            <button
              type="button"
              onClick={onCreate}
              data-testid="content-create-btn"
              className="hidden h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 text-[13.5px] font-semibold text-background transition-opacity hover:opacity-90 md:inline-flex"
            >
              <Plus className="size-4" aria-hidden="true" />
              {c.createButton}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
