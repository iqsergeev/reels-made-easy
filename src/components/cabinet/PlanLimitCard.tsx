import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import {
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Coins,
  Layers,
  Lock,
  MessageSquareText,
  Mic,
  Repeat,
  ScanSearch,
  Sparkles,
  Video,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/cabinet-i18n";
import { useLang } from "@/lib/i18n";
import { DEMO_VIDEOS } from "@/lib/demo-limit";
import { getPayMethod } from "@/lib/lava-methods";
import { FULL_MONTHLY_CREDITS, LAUNCH_SUBSCRIPTION_RUB } from "@/lib/production-launch";
import { planLimitReason, requestOpenPlan, type PlanLimitReason } from "@/lib/plan-limit";
import { cn } from "@/lib/utils";
import { OldPriceInline } from "./PriceTag";

export type PlanLimitSlideId = "basic" | "full";

const BASIC_ICONS = [Clapperboard, Video, ScanSearch, CalendarClock, MessageSquareText] as const;
const FULL_ICONS = [Check, Sparkles, Layers, Mic, Repeat, Coins] as const;
const SWIPE_THRESHOLD_PX = 36;

/**
 * Карточка подписки вместо красной ошибки: что не входит, слайдер между «Базовый» и «Полный доступ»
 * со всеми преимуществами и кнопка оформления.
 * Платёж не трогаем: кнопка ведёт на существующий экран «Подписка» с оплатой.
 */
export function PlanLimitCard({
  reason = "plan",
  defaultPlan = "basic",
  onOpenPlan,
  className,
}: {
  reason?: PlanLimitReason;
  /** Какую подписку открыть первой в слайдере. */
  defaultPlan?: PlanLimitSlideId;
  /** Открыть «Подписку». Без него - событие, которое слушает кабинет. */
  onOpenPlan?: (() => void) | undefined;
  className?: string;
}) {
  const t = useT();
  const { lang } = useLang();
  const p = t.planLimit;
  const launch = t.subscriptionPage.launch;
  const [activePlan, setActivePlan] = useState<PlanLimitSlideId>(defaultPlan);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const basicPrice = getPayMethod(lang === "en" ? "card_foreign" : "card_ru").price.replace(/ /g, "\u00a0");
  const fullPrice = LAUNCH_SUBSCRIPTION_RUB.full.replace(/ /g, "\u00a0");
  const open = () => (onOpenPlan ? onOpenPlan() : void requestOpenPlan());

  const slides: readonly {
    id: PlanLimitSlideId;
    name: string;
    badge?: string;
    tagline: string;
    price: string;
    showOldPrice: boolean;
    items: readonly { title: string; text: string }[];
    icons: readonly (typeof BASIC_ICONS)[number][] | readonly (typeof FULL_ICONS)[number][];
  }[] = [
    {
      id: "basic",
      name: launch.backings,
      badge: launch.bestSeller,
      tagline: launch.backingsTagline,
      price: basicPrice,
      showOldPrice: true,
      items: p.items(DEMO_VIDEOS),
      icons: BASIC_ICONS,
    },
    {
      id: "full",
      name: launch.full,
      tagline: launch.fullTagline,
      price: fullPrice,
      showOldPrice: true,
      items: p.fullItems(FULL_MONTHLY_CREDITS),
      icons: FULL_ICONS,
    },
  ];

  const activeIndex = activePlan === "full" ? 1 : 0;
  const currentSlide = slides[activeIndex] ?? slides[0]!;

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = e.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < SWIPE_THRESHOLD_PX || Math.abs(dx) <= Math.abs(dy)) return;
    setActivePlan(dx < 0 ? "full" : "basic");
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      setActivePlan("full");
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActivePlan("basic");
    }
  }

  return (
    <div className={cn("min-w-0 space-y-2", className)} data-testid="plan-limit" data-reason={reason}>
      <p className="text-[15px] font-medium leading-snug text-foreground" data-testid="plan-limit-lead">
        {reason === "demo"
          ? p.leadDemo
          : reason === "hook"
            ? p.leadHook
            : reason === "express"
              ? p.leadExpress
              : reason === "yapping"
                ? p.leadYapping
                : p.leadPlan}{" "}
        <span className="text-muted-foreground">
          {reason === "demo" || reason === "hook" || reason === "express" || reason === "yapping"
            ? p.leadSub
            : p.leadPlanSub}
        </span>
      </p>
      <section
        aria-label={p.aria}
        data-testid="plan-limit-card"
        data-active-plan={activePlan}
        className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        <div
          role="tablist"
          aria-label={p.sliderAria}
          data-testid="plan-limit-switcher"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted p-1"
        >
          {slides.map((slide) => {
            const selected = activePlan === slide.id;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`plan-limit-panel-${slide.id}`}
                id={`plan-limit-tab-${slide.id}`}
                data-testid={`plan-limit-tab-${slide.id}`}
                onClick={() => setActivePlan(slide.id)}
                className={cn(
                  "flex min-w-0 cursor-pointer flex-col items-center justify-center rounded-lg px-2 py-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected
                    ? "bg-foreground text-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span className="truncate text-[13px] font-semibold leading-tight">{slide.name}</span>
                <span
                  className={cn(
                    "mt-0.5 whitespace-nowrap text-[12px] font-medium leading-tight",
                    selected ? "text-background/80" : "text-muted-foreground",
                  )}
                >
                  {slide.price}
                </span>
              </button>
            );
          })}
        </div>

        <div
          data-testid="plan-limit-slider"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="mt-4 overflow-hidden touch-pan-y"
        >
          <div
            data-testid="plan-limit-track"
            className="flex w-[200%] items-start transition-transform duration-300 ease-out motion-reduce:transition-none"
            style={{ transform: activeIndex === 0 ? "translateX(0%)" : "translateX(-50%)" }}
          >
            {slides.map((slide) => {
              const isActive = activePlan === slide.id;
              return (
                <div
                  key={slide.id}
                  id={`plan-limit-panel-${slide.id}`}
                  role="tabpanel"
                  aria-labelledby={`plan-limit-tab-${slide.id}`}
                  aria-hidden={!isActive}
                  data-testid={`plan-limit-slide-${slide.id}`}
                  data-active={isActive ? "true" : "false"}
                  className="w-1/2 min-w-0 shrink-0 px-0.5"
                >
                  <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <h3 className="text-[18px] font-semibold leading-tight text-foreground">{slide.name}</h3>
                      {slide.badge ? (
                        <span className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                          {slide.badge}
                        </span>
                      ) : null}
                    </div>
                    <span className="whitespace-nowrap text-[14px] font-medium text-muted-foreground">
                      {slide.showOldPrice ? <OldPriceInline price={slide.price} className="text-[13px]" /> : null}
                      {p.perMonth(slide.price)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[13px] leading-snug text-muted-foreground">{slide.tagline}</p>
                  <ul className="mt-3.5 space-y-2.5" data-testid={`plan-limit-items-${slide.id}`}>
                    {slide.items.map((item, i) => {
                      const Icon = slide.icons[i] ?? Clapperboard;
                      return (
                        <li key={item.title} className="flex min-w-0 items-start gap-2.5">
                          <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
                            <Icon className="size-3.5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 text-[13.5px] leading-snug">
                            <span className="block font-semibold text-foreground">{item.title}</span>
                            <span className="block text-muted-foreground">{item.text}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-border pt-3">
          <button
            type="button"
            aria-label={p.prevPlan}
            data-testid="plan-limit-prev"
            disabled={activeIndex === 0}
            onClick={() => setActivePlan("basic")}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-muted/60 text-foreground transition-colors hover:bg-muted disabled:cursor-default disabled:opacity-35"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2" aria-label={p.swipeHint}>
            {slides.map((slide) => {
              const selected = activePlan === slide.id;
              return (
                <button
                  key={slide.id}
                  type="button"
                  aria-label={slide.name}
                  aria-pressed={selected}
                  data-testid={`plan-limit-dot-${slide.id}`}
                  onClick={() => setActivePlan(slide.id)}
                  className={cn(
                    "h-1.5 cursor-pointer rounded-full transition-all",
                    selected ? "w-5 bg-foreground" : "w-1.5 bg-muted-foreground/40 hover:bg-muted-foreground/70",
                  )}
                />
              );
            })}
          </div>
          <button
            type="button"
            aria-label={p.nextPlan}
            data-testid="plan-limit-next"
            disabled={activeIndex === 1}
            onClick={() => setActivePlan("full")}
            className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-muted/60 text-foreground transition-colors hover:bg-muted disabled:cursor-default disabled:opacity-35"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>

        <Button
          variant="hero"
          size="xl"
          className="mt-3.5 h-12 w-full"
          onClick={open}
          data-testid="plan-limit-pay"
        >
          {p.buttonFor(currentSlide.name)}
        </Button>
      </section>
    </div>
  );
}

/**
 * Та же карточка подписки, но окном поверх экрана: открывается, когда без подписки сборка упёрлась в лимит,
 * чтобы было понятно - перед сборкой нужно оформить подписку. В карточке «Собери» больше не висит.
 */
export function PlanLimitDialog({
  error,
  force,
  onOpenPlan,
}: {
  error: string | null | undefined;
  /** Сервер прямо сказал «нужна оплата» (paymentRequired). */
  force?: boolean;
  onOpenPlan?: (() => void) | undefined;
}) {
  const t = useT();
  const reason = error ? (planLimitReason(error) ?? (force ? "plan" : null)) : null;
  const [open, setOpen] = useState(false);
  // Новый отказ снова открывает окно: перед каждым запросом сборки ошибка сбрасывается, поэтому повторный отказ - новое значение.
  useEffect(() => {
    setOpen(Boolean(reason));
  }, [reason, error]);
  if (!error) return null;
  // Обычная ошибка - не окно подписки: её по-прежнему показывает сам экран.
  if (!reason) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="max-h-[90dvh] w-[min(92vw,440px)] max-w-none overflow-y-auto rounded-2xl p-4 pt-10 sm:p-5 sm:pt-10"
        data-testid="plan-limit-dialog"
      >
        <DialogTitle className="flex min-w-0 items-center gap-2 pr-6 text-base font-semibold leading-snug">
          <Lock className="size-4 shrink-0" aria-hidden="true" />
          {t.planLimit.dialogTitle}
        </DialogTitle>
        <PlanLimitCard
          reason={reason}
          onOpenPlan={() => {
            setOpen(false);
            if (onOpenPlan) onOpenPlan();
            else void requestOpenPlan();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Вместо красной строки ошибки: отказ по подписке - карточка, любая другая ошибка - как раньше.
 */
export function PlanErrorNote({
  error,
  className,
  onOpenPlan,
  force,
}: {
  error: string | null | undefined;
  className?: string;
  onOpenPlan?: (() => void) | undefined;
  /** Сервер прямо сказал «нужна оплата» (paymentRequired). */
  force?: boolean;
}) {
  if (!error) return null;
  const reason = planLimitReason(error) ?? (force ? "plan" : null);
  if (reason) return <PlanLimitCard reason={reason} onOpenPlan={onOpenPlan} className={cn("mt-4", className)} />;
  return (
    <p role="alert" className={cn("mt-4 text-sm text-destructive", className)}>
      {error}
    </p>
  );
}
