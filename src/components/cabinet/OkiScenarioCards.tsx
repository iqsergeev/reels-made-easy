import { ArrowRight, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  filterScenarioCards,
  type OkiScenarioCard,
} from "@/lib/oki-scenario-cards";
import {
  getOkiScenarioLockedTier,
  okiLockedAriaHint,
  okiRequiredTierBadge,
  type OkiSubscriptionTier,
} from "@/lib/oki-plan-access";

/** На стартовом экране OKI показываем только эти сценарии; остальные остаются доступны через чат. */
const OKI_START_SCREEN_CARD_IDS: readonly string[] = ["backing-video", "yapping"];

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
  const visibleCards = filterScenarioCards("all").filter((card) => OKI_START_SCREEN_CARD_IDS.includes(card.id));
  return (
    <div
      className={cn("w-full min-w-0 space-y-2.5 text-left", className)}
      data-testid="oki-scenario-cards"
      data-subscription-tier={tier}
    >
      <h2
        className="text-center text-[19px] font-semibold leading-snug tracking-tight text-foreground sm:text-[20px]"
        data-testid="oki-scenario-heading"
      >
        Возможности xReels
      </h2>
      <div className="grid grid-cols-2 gap-2.5" data-testid="oki-scenario-grid">
        {visibleCards.map((card) => {
          const lockedTier = getOkiScenarioLockedTier(card.id, tier);
          const locked = lockedTier !== null;
          const featured = !locked && tier === "free" && card.id === "backing-video";
          const light = card.id === "backing-video";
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
                "group relative flex min-h-[150px] min-w-0 cursor-pointer flex-col gap-1.5 overflow-hidden rounded-[20px] border px-3.5 py-3 text-left shadow-sm transition-[border-color,box-shadow,transform,background-color,opacity] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                light
                  ? cn("border-black/15 bg-white text-zinc-950 shadow-[0_6px_20px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 hover:border-black/25 hover:bg-white dark:border-transparent dark:bg-zinc-100 dark:shadow-[0_16px_36px_rgba(0,0,0,0.5)] dark:hover:bg-white active:translate-y-0 active:scale-[0.99]", locked && "opacity-75")
                  : locked
                  ? "border-border/70 bg-card/65 opacity-65 hover:border-foreground/30 hover:bg-card/85 hover:opacity-85 active:scale-[0.99]"
                  : "border-black/80 bg-[#16161A] text-white shadow-[0_6px_20px_rgba(0,0,0,0.12),0_1px_3px_rgba(0,0,0,0.08)] dark:border-white/[0.16] hover:-translate-y-0.5 hover:border-white/40 hover:bg-zinc-900 hover:shadow-md dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] dark:hover:border-foreground/40 dark:hover:bg-muted/40 active:translate-y-0 active:scale-[0.99]",
              )}
            >
              <span className="flex flex-col-reverse items-start gap-2">
                <span
                  className={cn(
                    "order-2 min-w-0 break-words text-[17px] font-bold leading-tight tracking-tight sm:text-[20px]",
                    light ? "text-zinc-950" : locked ? "text-white/85" : "text-white",
                  )}
                  data-testid="oki-scenario-card-title"
                >
                  {card.title}
                </span>
                {locked ? (
                  <span
                    className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full", light ? "bg-zinc-950 text-white" : "bg-white/[0.14] text-zinc-200 dark:bg-[var(--pill)] dark:text-zinc-300")}
                    data-testid="oki-scenario-card-lock"
                    aria-hidden="true"
                  >
                    <Lock className="size-3" />
                  </span>
                ) : featured ? (
                  <span
                    className="shrink-0 rounded-full bg-zinc-950 px-2 py-1 text-[11px] font-bold leading-none text-white"
                    data-testid="oki-scenario-card-featured"
                  >
                    Начни с этого
                  </span>
                ) : card.id === "yapping" ? (
                  // «Яппинг»: вместо счётчика шагов - пульсирующая красная точка прямого эфира в той же строке (высота строки сохраняется)
                  <span
                    className="flex h-[19px] shrink-0 items-center"
                    data-testid="oki-scenario-card-live"
                    role="img"
                    aria-label="Прямой эфир"
                  >
                    <span className="relative flex size-2.5" aria-hidden="true">
                      <span className="absolute inline-flex size-full rounded-full bg-red-500 opacity-75 motion-safe:animate-ping" />
                      <span className="relative inline-flex size-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.7)]" />
                    </span>
                  </span>
                ) : (
                  <span
                    className={cn("shrink-0 rounded-full px-2 py-1 text-[11px] font-bold leading-none", light ? "bg-zinc-950 text-white" : "bg-white/[0.14] text-white dark:bg-[var(--pill)]")}
                    data-testid="oki-scenario-card-steps"
                  >
                    {card.steps.length} шага
                  </span>
                )}
              </span>
              <span
                className={cn("whitespace-normal break-words text-[12px] leading-[1.36]", light ? "text-zinc-600" : "text-white/80 dark:text-zinc-400")}
                data-testid="oki-scenario-card-subtitle"
              >
                {card.subtitle}
              </span>
              <span className="mt-auto pt-2">
                {locked ? (
                  <span
                    className={cn("inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium", light ? "bg-zinc-950 text-white" : "bg-white/[0.14] text-zinc-200 dark:bg-[var(--pill)] dark:text-zinc-300")}
                    data-testid="oki-scenario-card-cta"
                  >
                    <Lock className="size-2.5 shrink-0" aria-hidden="true" />
                    <span>{okiRequiredTierBadge(lockedTier, lang)}</span>
                  </span>
                ) : featured ? (
                  <span
                    className="inline-flex w-fit items-center gap-1 rounded-full bg-zinc-950 px-3 py-1.5 text-[12.5px] font-semibold text-white"
                    data-testid="oki-scenario-card-cta"
                  >
                    <span>Начать бесплатно</span>
                    <ArrowRight className="size-3 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                ) : (
                  <span
                    className={cn("inline-flex w-fit items-center gap-1 rounded-full px-3 py-1.5 text-[12.5px] font-semibold shadow-[0_2px_6px_rgba(0,0,0,0.15)] transition-colors duration-200", light ? "bg-zinc-950 text-white" : "bg-white text-zinc-950")}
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
