import { CreditCard } from "lucide-react";
import { Lead } from "./ChoiceChip";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { PaywallCard } from "./PaywallCard";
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
  demoRemaining: number;
  /** Для скриншотов и тестов. */
  now?: Date;
};

/**
 * «Подписка»: открывается из меню аккаунта и из всех кнопок «Выбрать тариф» / «Оформить подписку».
 * Текущий тариф, срок, остаток демо и оплата (PaywallCard, lava.top) - логика оплаты не менялась,
 * раньше этот блок был разделом «Тариф» во вкладке «Профиль».
 */
export function SubscriptionScreen(p: SubscriptionScreenProps) {
  const t = useT();
  const active = p.plan === "active";

  return (
    <>
      <h1 className="text-[32px] leading-tight">{t.subscriptionPage.title}</h1>
      <Lead>{t.subscriptionPage.lead}</Lead>

      <section
        id={SUBSCRIPTION_ANCHOR}
        aria-label={t.profile.planTitle}
        className="mb-8 mt-7 max-w-[720px] scroll-mt-20"
      >
        <h3 className="text-[17px] font-semibold">{t.profile.planTitle}</h3>
        <div className="mt-3 rounded-lg border border-border bg-card p-4 sm:p-5">
          <div className="flex items-center gap-2 text-[15px] font-semibold">
            <CreditCard className="size-4 shrink-0 text-brand" aria-hidden="true" />
            {active ? t.profile.planActive : t.profile.planDemo}
          </div>
          {!active && (
            <p className="mt-1.5 text-sm text-muted-foreground">
              {t.profile.demoLeft(p.demoRemaining)}
            </p>
          )}
          {active && p.subscriptionExpiresAt && (
            <SubscriptionUntil
              expiresAt={p.subscriptionExpiresAt}
              onRenew={p.onRenew}
              now={p.now}
              className="mt-3"
            />
          )}
        </div>
        {(!active || p.renewing) && <PaywallCard email={p.email} total={p.total} />}
      </section>
    </>
  );
}
