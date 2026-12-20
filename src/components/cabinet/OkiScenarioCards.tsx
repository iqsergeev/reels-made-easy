import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  OKI_SCENARIO_CATEGORIES,
  filterScenarioCards,
  type OkiScenarioCard,
  type OkiScenarioCategory,
} from "@/lib/oki-scenario-cards";

/** Карточки-сценарии нового чата OKI: название, описание и счётчик шагов, без картинок. Монохромная палитра xReels. */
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
    <div className={cn("w-full min-w-0 space-y-3 text-left", className)} data-testid="oki-scenario-cards">
      <div className="flex flex-wrap items-center justify-center gap-1.5" role="tablist" aria-label="Категории сценариев" data-testid="oki-scenario-categories">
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
                "cursor-pointer rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active ? "bg-[#F5F5F5] text-[#0A0A0A]" : "bg-[#2E2E2E]/70 text-[#A3A3A3] hover:bg-[#2E2E2E] hover:text-[#F5F5F5]",
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="oki-scenario-grid">
        {visibleCards.map((card) => (
          <button
            key={card.id}
            type="button"
            disabled={disabled}
            data-testid={`oki-scenario-card-${card.id}`}
            onClick={() => onSelect(card)}
            className="flex min-w-0 cursor-pointer flex-col gap-1 rounded-[14px] border border-[#2A2A2A] bg-[#141414] px-3.5 py-3 text-left transition-colors hover:border-[#525252] hover:bg-[#191919] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-[14px] font-semibold leading-snug text-[#F5F5F5]" data-testid="oki-scenario-card-title">{card.title}</span>
              <span className="shrink-0 rounded-full bg-[#2E2E2E] px-2 py-0.5 text-[11px] font-medium text-[#A3A3A3]" data-testid="oki-scenario-card-steps">
                {card.steps.length} шага
              </span>
            </span>
            <span className="line-clamp-2 text-[12.5px] leading-[1.4] text-[#A3A3A3]" data-testid="oki-scenario-card-subtitle">{card.subtitle}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
