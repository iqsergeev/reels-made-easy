import { CreditCard, Lock } from "lucide-react";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { PaywallCard } from "./PaywallCard";
import { PromoBanner } from "./PromoBanner";
import { useT } from "@/lib/cabinet-i18n";
import { SUBSCRIPTION_ANCHOR } from "@/lib/profile-sections";
import type { Plan } from "@/lib/plan";
import { useLang } from "@/lib/i18n";
import { FULL_MONTHLY_CREDITS, LAUNCH_SUBSCRIPTION_RUB } from "@/lib/production-launch";

export type SubscriptionScreenProps = {
  plan: Plan;
  /** Конец оплаченного тарифа (только у платных). */
  subscriptionExpiresAt?: string | null;
  /** «Продлить»: показать карточку оплаты здесь же. */
  onRenew: () => void;
  /** Платный нажал «Продлить» — показываем карточку оплаты. */
  renewing?: boolean;
  email: string | null;
  /** Сколько роликов в партии по подписке (для карточки оплаты). */
  total: number;
  /** Для скриншотов и тестов. */
  now?: Date;
  /** Встроен в «Социальные сети»: заголовок - h2, без отдельной страницы. */
  embedded?: boolean;
};

/**
 * Блок тарифа и оплаты. Живёт в «Социальных сетях» под подключением сетей.
 * Старый адрес ?section=subscription открывает этот же блок.
 * Срок тарифа с «Продлить» (у платных) и оплата (PaywallCard).
 */
export function SubscriptionScreen(p: SubscriptionScreenProps) {
  const t = useT();
  const active = p.plan === "active";
  const Title = p.embedded ? "h2" : "h1";

  return (
    <div data-testid="subscription-screen">
      <Title className="text-[32px] leading-tight">{t.subscriptionPage.title}</Title>

      {/* Без заголовка «Тариф», подзаголовка и карточки «Демо, осталось N роликов»: у демо сразу оплата. */}
      <section
        id={SUBSCRIPTION_ANCHOR}
        aria-label={t.subscriptionPage.title}
        className="mb-8 mt-5 max-w-[720px] scroll-mt-20"
      >
        {active && (
          <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <div className="flex items-center gap-2 text-[15px] font-semibold">
              <CreditCard className="size-4 shrink-0 text-brand" aria-hidden="true" />
              {t.profile.planActive}
            </div>
            {p.subscriptionExpiresAt && (
              <SubscriptionUntil
                expiresAt={p.subscriptionExpiresAt}
                onRenew={p.onRenew}
                now={p.now}
                className="mt-3"
              />
            )}
          </div>
        )}
        {/* Баннер скидки - только пока нет подписки: платным он не нужен, у них «Продлить». */}
        {!active && (
          <PromoBanner
            className="max-w-[760px]"
            onGet={() =>
              document.getElementById("paywall")?.scrollIntoView({ behavior: "smooth", block: "center" })
            }
          />
        )}
        {(!active || p.renewing) && <PaywallCard email={p.email} total={p.total} />}
      </section>
      <LaunchSubscriptions />
    </div>
  );
}

/** The future catalog is informational only. The existing checkout never uses these prices. */
function LaunchSubscriptions() {
  const t = useT();
  const { lang } = useLang();
  const c = t.subscriptionPage.launch;
  return (
    <section data-testid="launch-subscriptions" aria-label={c.title} className="mb-8 max-w-[720px]">
      <h3 className="text-[20px] font-semibold">{c.title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{c.pending}</p>
      <div className="mt-4 grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2">
        {(["backings", "full"] as const).map((id) => (
          <article key={id} data-testid={"launch-plan-" + id} className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[16px] font-semibold">{c[id]}</h4>
              {id === "full" && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-1 text-xs font-medium">
                  <Lock className="size-3" aria-hidden="true" />{c.later}
                </span>
              )}
            </div>
            {lang === "ru" ? (
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <span className="whitespace-nowrap font-display text-[30px] font-bold leading-tight">{LAUNCH_SUBSCRIPTION_RUB[id]}</span>
                <span className="text-sm font-medium text-muted-foreground">{t.paywall.perMonth}</span>
              </p>
            ) : (
              <p className="mt-3 text-sm font-semibold">{c.priceLater}</p>
            )}
            <ul className="mt-4 list-disc space-y-1 pl-4 text-sm">
              {(id === "backings" ? c.backingsIncludes : [...c.fullIncludes, c.credits(FULL_MONTHLY_CREDITS)])
                .map((item) => <li key={item}>{item}</li>)}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
