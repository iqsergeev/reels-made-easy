import { ArrowRight, Clapperboard, ImageIcon, Lock, Mic, Scissors, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  filterScenarioCards,
  type OkiScenarioCard,
} from "@/lib/oki-scenario-cards";
import {
  getOkiScenarioLockedTier,
  isTierLocked,
  okiLockedAriaHint,
  okiRequiredTierBadge,
  type OkiSubscriptionTier,
} from "@/lib/oki-plan-access";

/** На стартовом экране OKI показываем только эти сценарии; остальные остаются доступны через чат. */
const OKI_START_SCREEN_CARD_IDS: readonly string[] = ["backing-video", "yapping"];

/** Компактные карточки-сценарии нового чата OKI: название, описание, счётчик шагов и призыв «Начать», без картинок. Токены темы из styles.css. */
/** Декоративные иллюстрации справа на карточках сценариев (только sm+). */
function OkiScenarioArt({ id }: { id: string }) {
  if (id === "backing-video") {
    return (
      <span
        className="pointer-events-none absolute right-3 top-1/2 hidden h-[118px] w-[104px] -translate-y-1/2 sm:block lg:right-4 lg:h-[132px] lg:w-[116px]"
        data-testid="oki-scenario-card-art"
        aria-hidden="true"
      >
        <span className="absolute left-0 top-3 h-[86%] w-[62%] -rotate-[10deg] rounded-[12px] bg-gradient-to-b from-zinc-400 to-zinc-600 shadow-md" />
        <span className="absolute right-0 top-0 flex h-full w-[74%] rotate-[6deg] flex-col overflow-hidden rounded-[12px] border-2 border-white bg-gradient-to-b from-zinc-700 via-amber-200/70 to-zinc-800 shadow-[0_8px_20px_rgba(0,0,0,0.25)]">
          <span className="mx-1.5 mt-[34%] rounded-[4px] bg-white px-1 py-0.5 text-center text-[7.5px] font-bold leading-tight text-zinc-950 lg:text-[8.5px]">
            Как всё успевать и не выгорать
          </span>
        </span>
      </span>
    );
  }
  if (id === "yapping") {
    return (
      <span
        className="pointer-events-none absolute right-3 top-1/2 hidden h-[110px] w-[112px] -translate-y-1/2 sm:block lg:right-4 lg:w-[124px]"
        data-testid="oki-scenario-card-art"
        aria-hidden="true"
      >
        <span className="absolute left-0 top-5 h-[44px] w-[60px] rounded-[12px] bg-white/[0.08]" />
        <span className="absolute right-1 top-0 flex size-8 items-center justify-center rounded-full bg-white text-zinc-950 shadow-md">
          <Mic className="size-4" />
        </span>
        <span className="absolute bottom-1 right-0 flex h-[60px] w-[86%] flex-col justify-center gap-1.5 rounded-[12px] bg-white px-2.5 shadow-[0_8px_20px_rgba(0,0,0,0.3)]">
          <span className="h-[4px] w-full rounded-full bg-zinc-900" />
          <span className="h-[4px] w-[80%] rounded-full bg-zinc-400" />
          <span className="h-[4px] w-[60%] rounded-full bg-zinc-300" />
        </span>
      </span>
    );
  }
  const Icon = id === "neural-video" ? Clapperboard : id === "avatar-video" ? UserRound : id === "neural-image" ? ImageIcon : id === "video-montage" ? Scissors : null;
  if (Icon) {
    return (
      <span
        className="pointer-events-none absolute right-3 top-1/2 hidden h-[104px] w-[96px] -translate-y-1/2 sm:block lg:right-4"
        data-testid="oki-scenario-card-art"
        aria-hidden="true"
      >
        <span className="absolute left-0 top-2 h-[92px] w-[62px] -rotate-[10deg] rounded-[12px] bg-white/[0.08]" />
        <span className="absolute right-0 top-1 flex h-[94px] w-[70px] rotate-[6deg] items-center justify-center rounded-[12px] bg-white text-zinc-950 shadow-[0_8px_20px_rgba(0,0,0,0.3)]">
          <Icon className="size-8" strokeWidth={1.6} />
        </span>
      </span>
    );
  }
  return null;
}

export type OkiExtraFeature = "avatar-video" | "neural-image" | "video-montage";

type DisplayCard =
  | { id: OkiScenarioCard["id"]; title: string; subtitle: string; scenario: OkiScenarioCard }
  | { id: OkiExtraFeature; title: string; subtitle: string; scenario?: undefined };

export function OkiScenarioCards({
  onSelect,
  onExtraSelect,
  onExtraLockedSelect,
  onLockedSelect,
  tier = "full",
  lang = "ru",
  disabled,
  className,
}: {
  onSelect: (card: OkiScenarioCard) => void;
  onExtraSelect?: (feature: OkiExtraFeature) => void;
  onExtraLockedSelect?: (title: string, requiredTier: "basic" | "full") => void;
  onLockedSelect?: (card: OkiScenarioCard, requiredTier: "basic" | "full") => void;
  tier?: OkiSubscriptionTier;
  lang?: "ru" | "en";
  disabled?: boolean;
  className?: string;
}) {
  const scenarios = filterScenarioCards("all");
  const neural = scenarios.find((card) => card.id === "neural-video");
  const visibleCards: DisplayCard[] = [...OKI_START_SCREEN_CARD_IDS, "neural-video"].flatMap((id) => {
    const card = id === "neural-video" ? neural : scenarios.find((c) => c.id === id);
    return card ? [{ id: card.id, title: card.title, subtitle: card.subtitle, scenario: card }] : [];
  });
  visibleCards.push(
    { id: "avatar-video", title: "Видео с аватаром", subtitle: "Говорящий аватар: выбери фото, текст и голос" },
    { id: "neural-image", title: "Картинка с нейросетями", subtitle: "Картинка по твоему описанию для поста или обложки" },
    { id: "video-montage", title: "Монтаж из твоих видео", subtitle: "Загрузи до 10 клипов - выберу дубли, уберу паузы и добавлю субтитры" },
  );
  return (
    <div
      className={cn("w-full min-w-0 space-y-2.5 text-left", className)}
      data-testid="oki-scenario-cards"
      data-subscription-tier={tier}
    >
      <h2
        className="text-left text-[19px] font-semibold leading-snug tracking-tight text-foreground sm:text-[20px]"
        data-testid="oki-scenario-heading"
      >
        Возможности xReels
      </h2>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4" data-testid="oki-scenario-grid">
        {visibleCards.map((card) => {
          const lockedTier = card.scenario
            ? getOkiScenarioLockedTier(card.scenario.id, tier)
            : isTierLocked("full", tier) ? "full" : null;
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
                if (card.scenario) {
                  if (locked) {
                    onLockedSelect?.(card.scenario, lockedTier);
                    return;
                  }
                  onSelect(card.scenario);
                  return;
                }
                if (locked) {
                  onExtraLockedSelect?.(card.title, lockedTier);
                  return;
                }
                onExtraSelect?.(card.id);
              }}
              className={cn(
                visibleCards.length % 2 === 1 && card === visibleCards[visibleCards.length - 1] && "col-span-2",
                "group relative flex min-h-[150px] min-w-0 cursor-pointer flex-col gap-1.5 overflow-hidden rounded-[20px] border px-3.5 py-3 text-left shadow-sm transition-[border-color,box-shadow,transform,background-color,opacity] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
                light
                  ? cn("border-black/15 bg-white text-zinc-950 shadow-[0_6px_20px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 hover:border-black/25 hover:bg-white dark:border-transparent dark:bg-zinc-100 dark:shadow-[0_16px_36px_rgba(0,0,0,0.5)] dark:hover:bg-white active:translate-y-0 active:scale-[0.99]", locked && "opacity-75")
                  : locked
                  ? "border-border/70 bg-card/65 opacity-65 hover:border-foreground/30 hover:bg-card/85 hover:opacity-85 active:scale-[0.99]"
                  : "border-black/80 bg-[#16161A] text-white shadow-[0_6px_20px_rgba(0,0,0,0.12),0_1px_3px_rgba(0,0,0,0.08)] dark:border-white/[0.16] hover:-translate-y-0.5 hover:border-white/40 hover:bg-zinc-900 hover:shadow-md dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] dark:hover:border-foreground/40 dark:hover:bg-muted/40 active:translate-y-0 active:scale-[0.99]",
              )}
            >
              <OkiScenarioArt id={card.id} />
              <span className="relative flex flex-col items-start gap-2 sm:pr-[118px] lg:pr-[132px]">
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
                ) : null}
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className={cn(
                      "min-w-0 break-words text-[17px] font-bold leading-tight tracking-tight sm:text-[20px]",
                      light ? "text-zinc-950" : locked ? "text-white/85" : "text-white",
                    )}
                    data-testid="oki-scenario-card-title"
                  >
                    {card.title}
                  </span>
                  {card.id === "yapping" && !locked ? (
                    // «Яппинг»: пульсирующая красная точка прямого эфира справа от заголовка, по его вертикальному центру
                    <span
                      className="inline-flex shrink-0 items-center"
                      data-testid="oki-scenario-card-live"
                      role="img"
                      aria-label="Прямой эфир"
                    >
                      <span className="relative flex size-2.5" aria-hidden="true">
                        <span className="absolute inline-flex size-full rounded-full bg-red-500 opacity-75 motion-safe:animate-ping" />
                        <span className="relative inline-flex size-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.7)]" />
                      </span>
                    </span>
                  ) : null}
                </span>
              </span>
              <span
                className={cn("relative whitespace-normal break-words text-[12px] leading-[1.36] sm:pr-[118px] lg:pr-[132px]", light ? "text-zinc-600" : "text-white/80 dark:text-zinc-400")}
                data-testid="oki-scenario-card-subtitle"
              >
                {card.subtitle}
              </span>
              <span className="relative mt-auto pt-2">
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
