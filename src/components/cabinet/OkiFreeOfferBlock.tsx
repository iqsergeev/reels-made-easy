import { useEffect, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { FREE_LIMITS } from "@/lib/demo-limit";
import {
  FULL_MONTHLY_CREDITS,
  INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE,
  LAUNCH_SUBSCRIPTION_RUB,
} from "@/lib/production-launch";
import { cn } from "@/lib/utils";
import { checkoutPaymentUrl } from "./SubscriptionScreen";

type PaidPlanId = "backings" | "full";

/**
 * Стартовый блок предложения для пользователей на бесплатном доступе:
 * показывает, что даёт xReels, что доступно бесплатно и какие возможности
 * открываются в уровнях «Базовый» (1 690 ₽) и «Полный доступ» (4 990 ₽).
 * Оплата запускается прямо здесь без ухода из чата OKI.
 */
export function OkiFreeOfferBlock({
  lang = "ru",
  className,
  onNavigate,
}: {
  lang?: "ru" | "en";
  className?: string;
  /** Для тестов: перехват перехода на страницу оплаты. */
  onNavigate?: ((url: string) => void) | undefined;
}) {
  const en = lang === "en";
  const [offers, setOffers] = useState<{ backings: boolean; full: boolean } | null>(null);
  const [catalogReady, setCatalogReady] = useState(false);
  const [busyPlan, setBusyPlan] = useState<PaidPlanId | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    if (!en) {
      void import("@/lib/manual-plans.functions")
        .then((api) => api.getManualPlans())
        .then((res) => {
          if (!alive) return;
          setOffers(res);
          setCatalogReady(true);
        })
        .catch(() => {
          if (alive) setCatalogReady(true);
        });
    }
    return () => {
      alive = false;
    };
  }, [en]);

  async function handleCheckout(plan: PaidPlanId) {
    if (busyPlan) return;
    setError("");
    setBusyPlan(plan);
    try {
      const api = await import("@/lib/manual-plans.functions");
      const result = await api.createManualPlanInvoice({
        data: {
          plan,
          origin: window.location.origin,
          returnTo: "chat",
        },
      });
      const paymentUrl = result.ok ? checkoutPaymentUrl(result.paymentUrl) : null;
      if (paymentUrl) {
        if (onNavigate) onNavigate(paymentUrl);
        else window.location.assign(paymentUrl);
        return;
      }
      setError(
        en
          ? "Could not open checkout. Try again."
          : "Не удалось открыть оплату. Попробуй ещё раз.",
      );
    } catch {
      setError(
        en
          ? "Could not open checkout. Try again."
          : "Не удалось открыть оплату. Попробуй ещё раз.",
      );
    } finally {
      setBusyPlan(null);
    }
  }

  const levels = en
    ? [
        {
          id: "free" as const,
          name: "Free",
          badge: "Your level",
          price: "0 ₽",
          period: "",
          tagline: "Try xReels on your own clips - no card required",
          items: [
            `Up to ${FREE_LIMITS.backings} backing reels from your videos (1 hook or script per backing)`,
            "Account analysis and personal knowledge base",
            "5 Yapping teleprompter scripts",
          ],
          cta: null as string | null,
          highlight: false,
        },
        {
          id: "backings" as const,
          name: "Basic",
          badge: "Most popular",
          price: INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE,
          period: "",
          tagline: "Regular Reels with your face and voice without long editing",
          items: [
            "Account analysis and personal knowledge base",
            "Reels from your videos with clean subtitles",
            "Yapping with teleprompter",
            "Consilium of 4 flagship neural networks in OKI chat",
          ],
          cta: "Choose Basic",
          highlight: true,
        },
        {
          id: "full" as const,
          name: "Full access",
          badge: null as string | null,
          price: INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE,
          period: "",
          tagline: "AI video, avatars, carousels, visuals, and voiceovers",
          items: [
            "Everything in Basic",
            "AI video and digital avatars",
            "Trend carousels, images, and natural voiceover",
            `${FULL_MONTHLY_CREDITS.toLocaleString("en-US")} credits every month + auto-publishing`,
          ],
          cta: "Choose Full access",
          highlight: false,
        },
      ]
    : [
        {
          id: "free" as const,
          name: "Бесплатно",
          badge: "Твой уровень",
          price: "0 ₽",
          period: "",
          tagline: "Попробуй xReels на своих видео - без карты и установки",
          items: [
            `До ${FREE_LIMITS.backings} роликов с подложкой из твоих видео (по 1 хуку или сценарию)`,
            "Разбор аккаунта и персональная база знаний о тебе",
            "5 сценариев Яппинга с телесуфлёром",
          ],
          cta: null as string | null,
          highlight: false,
        },
        {
          id: "backings" as const,
          name: "Базовый",
          badge: "Хит продаж",
          price: LAUNCH_SUBSCRIPTION_RUB.backings,
          period: "/мес",
          tagline: "Регулярные Reels с твоим лицом и голосом - без долгого монтажа",
          items: [
            "Разбор аккаунта и персональная база знаний о тебе",
            "Reels из твоих видео с подложкой и чистыми субтитрами",
            "Яппинг с телесуфлёром - запись прямо в «Мой контент»",
            "Консилиум 4 флагманских нейросетей в чате OKI",
          ],
          cta: `Оформить за ${LAUNCH_SUBSCRIPTION_RUB.backings}/мес`,
          highlight: true,
        },
        {
          id: "full" as const,
          name: "Полный доступ",
          badge: null as string | null,
          price: LAUNCH_SUBSCRIPTION_RUB.full,
          period: "/мес",
          tagline: "Максимум нейросетей: ролики, аватары, карусели и озвучка",
          items: [
            "Всё, что входит в подписку «Базовый»",
            "Видео с нейросетями и цифровыми аватарами",
            "Карусели, картинки по трендовым шаблонам и озвучка",
            `${FULL_MONTHLY_CREDITS.toLocaleString("ru-RU")} кредитов каждый месяц и авторазмещение`,
          ],
          cta: `Оформить за ${LAUNCH_SUBSCRIPTION_RUB.full}/мес`,
          highlight: false,
        },
      ];

  return (
    <section
      aria-label={en ? "What xReels gives you" : "Что даёт xReels и уровни подписки"}
      data-testid="oki-free-offer-block"
      className={cn("w-full min-w-0 space-y-3", className)}
    >
      <div className="space-y-1">
        <h2 className="text-[16px] font-semibold tracking-tight text-foreground sm:text-[17px]">
          {en
            ? "What xReels gives you - from free start to full access"
            : "Что даёт xReels - бесплатно и по подписке"}
        </h2>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {en
            ? "xReels turns your camera-roll clips into ready Reels, writes hooks and scripts for your niche, and helps you publish regularly - all inside OKI chat."
            : "xReels собирает готовые Reels из твоих видео, пишет хуки и сценарии под твою нишу и помогает вести соцсети регулярно - прямо в чате OKI."}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
        {levels.map((lvl) => {
          const isPaid = lvl.id !== "free";
          const offerLater =
            isPaid && !en && catalogReady && offers !== null && !offers[lvl.id];
          const isBusy = busyPlan === lvl.id;
          return (
            <article
              key={lvl.id}
              data-testid={`oki-free-offer-level-${lvl.id}`}
              className={cn(
                "flex min-w-0 flex-col rounded-2xl border bg-card p-3.5",
                lvl.highlight ? "border-foreground/60" : "border-border",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <h3 className="text-[14.5px] font-semibold text-foreground">{lvl.name}</h3>
                {lvl.badge && (
                  <span className="inline-flex items-center rounded-full border border-border bg-[var(--pill)] px-2 py-0.5 text-[10.5px] font-medium text-foreground">
                    {lvl.badge}
                  </span>
                )}
              </div>

              <p className="mt-2 flex items-baseline gap-1">
                <span className="text-[20px] font-bold leading-tight text-foreground">
                  {lvl.price}
                </span>
                {lvl.period && (
                  <span className="text-[12px] text-muted-foreground">{lvl.period}</span>
                )}
              </p>

              <p className="mt-1.5 text-[12px] leading-snug text-muted-foreground">
                {lvl.tagline}
              </p>

              <ul className="mt-3 flex-1 space-y-1.5 text-[12px] leading-snug text-foreground">
                {lvl.items.map((item) => (
                  <li key={item} className="flex items-start gap-1.5">
                    <Check
                      className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">{item}</span>
                  </li>
                ))}
              </ul>

              {isPaid && lvl.cta && (
                <div className="mt-3.5 pt-1">
                  {offerLater ? (
                    <span className="inline-flex h-9 w-full items-center justify-center rounded-full border border-border bg-muted px-3 text-[12px] font-medium text-muted-foreground">
                      {en ? "Available soon" : "Чуть позже"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(busyPlan)}
                      onClick={() => void handleCheckout(lvl.id)}
                      data-testid={`oki-free-offer-pay-${lvl.id}`}
                      className={cn(
                        "inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-opacity disabled:opacity-50",
                        lvl.highlight
                          ? "bg-foreground text-background hover:opacity-90"
                          : "border border-border bg-[var(--pill)] text-foreground hover:border-foreground/50",
                      )}
                    >
                      {isBusy && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
                      {isBusy ? (en ? "Opening checkout..." : "Открываю оплату...") : lvl.cta}
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {error && (
        <p role="alert" data-testid="oki-free-offer-error" className="text-[12px] text-foreground">
          {error}
        </p>
      )}
    </section>
  );
}
