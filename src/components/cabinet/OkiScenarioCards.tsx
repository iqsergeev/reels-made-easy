import { useState } from "react";
import { ArrowRight, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  OKI_SCENARIO_CATEGORIES,
  filterScenarioCards,
  type OkiScenarioCard,
  type OkiScenarioCategory,
} from "@/lib/oki-scenario-cards";
import {
  getOkiScenarioLockedTier,
  okiLockedAriaHint,
  okiRequiredTierBadge,
  type OkiSubscriptionTier,
} from "@/lib/oki-plan-access";

/** Компактные карточки-сценарии нового чата OKI: название, описание, счётчик шагов и призыв «Начать», без картинок. Токены темы из styles.css. */
export function OkiScenarioCards({
  onSelect,
  onLockedSelect,
  tier = "full",
  lang = "ru",
  disabled,
  className,
}: {
  onSelect: (card: OkiScenarioCard) => void;
  onLockedSelect?: (card: OkiScenarioCard, requiredTier: "basic" | "full") => void;
  tier?: OkiSubscriptionTier;
  lang?: "ru" | "en";
  disabled?: boolean;
  className?: string;
}) {
  const [category, setCategory] = useState<OkiScenarioCategory>("all");
  const visibleCards = filterScenarioCards(category);
  return (
    <div
      className={cn("w-full min-w-0 space-y-2.5 text-left", className)}
      data-testid="oki-scenario-cards"
      data-subscription-tier={tier}
    >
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
        {visibleCards.map((card) => {
          const lockedTier = getOkiScenarioLockedTier(card.id, tier);
          const locked = lockedTier !== null;
          const featured = !locked && tier === "free" && card.id === "backing-video";
          return (
            <button
              key={card.id}
              type="button"
              disabled={!locked && disabled}
              data-testid={`oki-scenario-card-${card.id}`}
              data-locked={locked ? "true" : "false"}
              data-featured={featured ? "true" : undefined}
              data-required-tier={lockedTier ?? undefined}
              aria-label={locked ? okiLockedAriaHint(card.title, lockedTier, lang) : undefined}
              onClick={() => {
                if (locked) {
                  onLockedSelect?.(card, lockedTier);
                  return;
                }
                onSelect(card);
              }}
              className={cn(
                "group flex min-w-0 cursor-pointer flex-col gap-1 rounded-[12px] border px-3 py-2 text-left shadow-sm transition-[border-color,box-shadow,transform,background-color,opacity] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                featured
                  ? "border-2 border-foreground/80 bg-muted/60 shadow-md hover:-translate-y-0.5 hover:border-foreground active:translate-y-0 active:scale-[0.99]"
                  : locked
                  ? "border-border/70 bg-card/65 opacity-65 hover:border-foreground/30 hover:bg-card/85 hover:opacity-85 active:scale-[0.99]"
                  : "border-border bg-card hover:-translate-y-0.5 hover:border-foreground/40 hover:bg-muted/40 hover:shadow-md active:translate-y-0 active:scale-[0.99]",
              )}
            >
              <span className="flex items-start justify-between gap-1.5">
                <span
                  className={cn(
                    "min-w-0 break-words text-[13px] font-semibold leading-snug",
                    locked ? "text-foreground/85" : "text-foreground",
                  )}
                  data-testid="oki-scenario-card-title"
                >
                  {card.title}
                </span>
                {locked ? (
                  <span
                    className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[var(--pill)] text-muted-foreground"
                    data-testid="oki-scenario-card-lock"
                    aria-hidden="true"
                  >
                    <Lock className="size-3" />
                  </span>
                ) : featured ? (
                  <span
                    className="shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold leading-none text-primary-foreground"
                    data-testid="oki-scenario-card-featured"
                  >
                    Начни с этого
                  </span>
                ) : (
                  <span
                    className="shrink-0 rounded-full bg-[var(--pill)] px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground"
                    data-testid="oki-scenario-card-steps"
                  >
                    {card.steps.length} шага
                  </span>
                )}
              </span>
              <span
                className="whitespace-normal break-words text-[11.5px] leading-[1.35] text-muted-foreground"
                data-testid="oki-scenario-card-subtitle"
              >
                {card.subtitle}
              </span>
              <span className="mt-auto pt-1">
                {locked ? (
                  <span
                    className="inline-flex w-fit items-center gap-1 rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors duration-200 group-hover:text-foreground"
                    data-testid="oki-scenario-card-cta"
                  >
                    <Lock className="size-2.5 shrink-0" aria-hidden="true" />
                    <span>{okiRequiredTierBadge(lockedTier, lang)}</span>
                  </span>
                ) : featured ? (
                  <span
                    className="inline-flex w-fit items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11.5px] font-semibold text-primary-foreground"
                    data-testid="oki-scenario-card-cta"
                  >
                    <span>Начать бесплатно</span>
                    <ArrowRight className="size-3 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                ) : (
                  <span
                    className="inline-flex w-fit items-center gap-1 rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors duration-200 group-hover:bg-primary group-hover:text-primary-foreground"
                    data-testid="oki-scenario-card-cta"
                  >
                    <span>Начать</span>
                    <ArrowRight
                      className="size-3 transition-transform duration-200 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
