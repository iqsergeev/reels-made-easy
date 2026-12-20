import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  OKI_SCENARIO_CATEGORIES,
  filterScenarioCards,
  type OkiScenarioCard,
  type OkiScenarioCategory,
} from "@/lib/oki-scenario-cards";

/** Компактные карточки-сценарии нового чата OKI: название, описание, счётчик шагов и призыв «Начать», без картинок. Токены темы из styles.css. */
export function OkiScenarioCards({
  onSelect,
  disabled,
  className,
}: {
  onSelect: (card: OkiScenarioCard) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [category, setCategory] = useState<OkiScenarioCategory>("all");
  const visibleCards = filterScenarioCards(category);
  return (
    <div className={cn("w-full min-w-0 space-y-2.5 text-left", className)} data-testid="oki-scenario-cards">
      <div
        className="flex flex-wrap items-center justify-center gap-1.5"
        role="tablist"
        aria-label="Категории сценариев"
        data-testid="oki-scenario-categories"
      >
        {OKI_SCENARIO_CATEGORIES.map((tab) => {
          const active = tab.id === category;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`oki-scenario-tab-${tab.id}`}
              onClick={() => setCategory(tab.id)}
              className={cn(
                "cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-[var(--pill)] text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" data-testid="oki-scenario-grid">
        {visibleCards.map((card) => (
          <button
            key={card.id}
            type="button"
            disabled={disabled}
            data-testid={`oki-scenario-card-${card.id}`}
            onClick={() => onSelect(card)}
            className="group flex min-w-0 cursor-pointer flex-col gap-1 rounded-[12px] border border-border bg-card px-3 py-2 text-left shadow-sm transition-[border-color,box-shadow,transform,background-color] duration-200 hover:-translate-y-0.5 hover:border-foreground/40 hover:bg-muted/40 hover:shadow-md active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="flex items-start justify-between gap-1.5">
              <span
                className="min-w-0 text-[13px] font-semibold leading-snug text-foreground"
                data-testid="oki-scenario-card-title"
              >
                {card.title}
              </span>
              <span
                className="shrink-0 rounded-full bg-[var(--pill)] px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground"
                data-testid="oki-scenario-card-steps"
              >
                {card.steps.length} шага
              </span>
            </span>
            <span
              className="line-clamp-2 text-[11.5px] leading-[1.35] text-muted-foreground"
              data-testid="oki-scenario-card-subtitle"
            >
              {card.subtitle}
            </span>
            <span className="mt-auto pt-1">
              <span
                className="inline-flex w-fit items-center gap-1 rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors duration-200 group-hover:bg-primary group-hover:text-primary-foreground"
                data-testid="oki-scenario-card-cta"
              >
                Начать
                <ArrowRight
                  className="size-3 transition-transform duration-200 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
