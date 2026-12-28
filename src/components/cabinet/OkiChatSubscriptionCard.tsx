import { useEffect, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { LAUNCH_SUBSCRIPTION_RUB } from "@/lib/production-launch";
import { checkoutPaymentUrl } from "./SubscriptionScreen";
import type { OkiSubscriptionTier } from "@/lib/oki-plan-access";

export type OkiChatPlanId = "backings" | "full";

export const OKI_CHAT_PLANS: readonly {
  id: OkiChatPlanId;
  nameRu: string;
  nameEn: string;
  priceRu: string;
  includesRu: string;
  includesEn: string;
}[] = [
  {
    id: "backings",
    nameRu: "Базовый",
    nameEn: "Basic",
    priceRu: LAUNCH_SUBSCRIPTION_RUB.backings,
    includesRu: "Автоподложки, Яппинг и Консилиум 4 флагманских нейросетей в чате OKI",
    includesEn: "Auto-backings, Yapping and Consilium of 4 flagship neural networks in the OKI chat",
  },
  {
    id: "full",
    nameRu: "Полный доступ",
    nameEn: "Full access",
    priceRu: LAUNCH_SUBSCRIPTION_RUB.full,
    includesRu: "Нейросети, автопилот и авторазмещение",
    includesEn: "AI video, autopilot, and auto-publishing",
  },
];

/**
 * Текст ответа OKI при нажатии на закрытую карточку или шаблон.
 * Состав подписок строго из src/lib/oki-sales.ts, без выдуманных функций.
 */
export function buildLockedSubscriptionReplyText(
  featureTitle: string,
  requiredTier: "basic" | "full",
  lang: "ru" | "en" = "ru",
): string {
  if (lang === "en") {
    const needed = requiredTier === "basic" ? "Basic" : "Full access";
    return (
      `"${featureTitle}" is available in the ${needed} subscription.\n\n` +
      `Free: 5 backings, knowledge base, and scripts. ` +
      `Basic (${LAUNCH_SUBSCRIPTION_RUB.backings}/mo): auto-backings and Yapping. ` +
      `Full access (${LAUNCH_SUBSCRIPTION_RUB.full}/mo): AI video, autopilot, and auto-publishing.\n\n` +
      `Pick a subscription and tap Pay right here - after payment we will continue in this same chat.`
    );
  }
  const needed = requiredTier === "basic" ? "«Базовый»" : "«Полный доступ»";
  return (
    `«${featureTitle}» открывается в подписке ${needed}.\n\n` +
    `Бесплатно: 5 подложек, база знаний и сценарии. ` +
    `«Базовый» (${LAUNCH_SUBSCRIPTION_RUB.backings}/мес): автоподложки и Яппинг. ` +
    `«Полный доступ» (${LAUNCH_SUBSCRIPTION_RUB.full}/мес): нейросети и авторазмещение.\n\n` +
    `Выбери подписку и нажми «Оплатить» прямо здесь - после оплаты продолжим в этом же чате.`
  );
}

/**
 * Карточка выбора и оплаты подписки прямо внутри чата OKI.
 * Показывает обе подписки («Базовый» и «Полный доступ») и запускает оплату
 * через существующий серверный checkout без ухода в другой раздел кабинета.
 */
export function OkiChatSubscriptionCard({
  defaultPlan,
  currentTier,
  lang = "ru",
  onNavigate,
}: {
  defaultPlan: OkiChatPlanId;
  currentTier: OkiSubscriptionTier;
  lang?: "ru" | "en";
  /** Для тестов: перехват перехода на страницу оплаты. */
  onNavigate?: ((url: string) => void) | undefined;
}) {
  const en = lang === "en";
  const [selected, setSelected] = useState<OkiChatPlanId>(
    currentTier === "basic" ? "full" : defaultPlan,
  );
  const [offers, setOffers] = useState<{ backings: boolean; full: boolean } | null>(null);
  const [catalogReady, setCatalogReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (currentTier === "free") {
      void import("@/lib/manual-plans.functions")
        .then((api) => api.getManualPlans())
        .then((result) => {
          if (!active) return;
          setOffers(result);
          setCatalogReady(true);
        })
        .catch(() => {
          if (active) setCatalogReady(true);
        });
    }
    return () => {
      active = false;
    };
  }, [currentTier]);

  const activePlan = OKI_CHAT_PLANS.find((p) => p.id === selected) ?? OKI_CHAT_PLANS[0]!;
  const isAlreadyActive =
    currentTier === "full" || (currentTier === "basic" && selected === "backings");
  const isOfferLater =
    currentTier === "free" && catalogReady && offers !== null && !offers[selected];

  async function handlePay() {
    if (busy || isAlreadyActive) return;
    setError("");
    setBusy(true);
    try {
      const api = await import("@/lib/manual-plans.functions");
      const result = await api.createManualPlanInvoice({
        data: {
          plan: selected,
          origin: window.location.origin,
          returnTo: "chat",
        },
      });
      const paymentUrl = result.ok ? checkoutPaymentUrl(result.paymentUrl) : null;
      if (paymentUrl) {
        if (onNavigate) {
          onNavigate(paymentUrl);
        } else {
          window.location.assign(paymentUrl);
        }
        return;
      }
      setError(
        result.ok
          ? en
            ? "Could not start payment, try again."
            : "Не удалось создать оплату, попробуй ещё раз."
          : result.error,
      );
    } catch {
      setError(
        en
          ? "Could not start payment, try again."
          : "Не удалось создать оплату, попробуй ещё раз.",
      );
    }
    setBusy(false);
  }

  return (
    <div
      data-testid="oki-chat-subscription-card"
      data-selected-plan={selected}
      className="min-w-0 max-w-[540px] space-y-3"
    >
      <div
        role="radiogroup"
        aria-label={en ? "Choose a subscription" : "Выбор подписки"}
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      >
        {OKI_CHAT_PLANS.map((plan) => {
          const isSelected = selected === plan.id;
          const isCurrent =
            (currentTier === "basic" && plan.id === "backings") ||
            (currentTier === "full" && plan.id === "full");
          const unavailable =
            currentTier === "free" && catalogReady && offers !== null && !offers[plan.id];
          return (
            <button
              key={plan.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              data-testid={`oki-chat-plan-${plan.id}`}
              data-selected={isSelected ? "true" : "false"}
              onClick={() => {
                setSelected(plan.id);
                setError("");
              }}
              className={cn(
                "flex min-w-0 cursor-pointer flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isSelected
                  ? "border-foreground bg-card shadow-sm"
                  : "border-border bg-card/60 hover:border-foreground/40 hover:bg-card",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-[14px] font-semibold text-foreground">
                  {en ? plan.nameEn : plan.nameRu}
                </span>
                {isCurrent ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    <Check className="size-3" aria-hidden="true" />
                    {en ? "Active" : "Активна"}
                  </span>
                ) : unavailable ? (
                  <span className="rounded-full bg-[var(--pill)] px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {en ? "Soon" : "Скоро"}
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex size-4 shrink-0 items-center justify-center rounded-full border",
                      isSelected
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-transparent",
                    )}
                  >
                    {isSelected ? <Check className="size-2.5" /> : null}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-[20px] font-bold leading-tight text-foreground">
                  {plan.priceRu}
                </span>
                <span className="text-[12px] text-muted-foreground">
                  {en ? "/mo" : "/мес"}
                </span>
              </div>
              <p className="text-[12.5px] leading-snug text-muted-foreground">
                {en ? plan.includesEn : plan.includesRu}
              </p>
            </button>
          );
        })}
      </div>

      {isAlreadyActive ? (
        <p
          data-testid="oki-chat-plan-active-note"
          className="text-[13px] text-muted-foreground"
        >
          {currentTier === "basic" && selected === "backings"
            ? en
              ? "Basic subscription is active - you can continue in this chat."
              : "Подписка «Базовый» активна - можешь продолжать общение в этом чате."
            : en
              ? "Subscription is active - you can continue in this chat."
              : "Подписка активна - можешь продолжать общение в этом чате."}
        </p>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            data-testid="oki-chat-pay-button"
            disabled={busy || isAlreadyActive || isOfferLater}
            onClick={() => void handlePay()}
            className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-[14px] font-medium text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : null}
            {busy
              ? en
                ? "Opening payment..."
                : "Открываю оплату..."
              : isOfferLater
                ? en
                  ? "Coming soon"
                  : "Скоро откроется"
                : en
                  ? `Pay ${activePlan.priceRu}`
                  : `Оплатить ${activePlan.priceRu}`}
          </button>
          {error ? (
            <p
              role="alert"
              data-testid="oki-chat-pay-error"
              className="text-[13px] text-destructive"
            >
              {error}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
