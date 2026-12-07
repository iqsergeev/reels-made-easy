import { CreditCard } from "lucide-react";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { PaywallCard } from "./PaywallCard";
import { PromoBanner } from "./PromoBanner";
import { useT } from "@/lib/cabinet-i18n";
import { SUBSCRIPTION_ANCHOR } from "@/lib/profile-sections";
import type { Plan } from "@/lib/plan";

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
  /** МАКЕТ: «Оплата и подписка» - «Продлить» у даты не дублируем, ниже своя карточка «Продлить тариф». */
  hideInlineRenew?: boolean;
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
                onRenew={p.hideInlineRenew ? undefined : p.onRenew}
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
    </div>
  );
}
