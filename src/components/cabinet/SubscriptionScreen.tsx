import { useEffect, useState } from "react";
import { CreditCard, Lock } from "lucide-react";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { useT } from "@/lib/cabinet-i18n";
import { SUBSCRIPTION_ANCHOR } from "@/lib/profile-sections";
import type { Plan } from "@/lib/plan";
import { useLang } from "@/lib/i18n";
import {
  FULL_MONTHLY_CREDITS,
  INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE,
  LAUNCH_SUBSCRIPTION_RUB,
} from "@/lib/production-launch";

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
 * Дату окончания показывает отдельно от каталога; новый счёт не создаётся.
 */
export function SubscriptionScreen(p: SubscriptionScreenProps) {
  const t = useT();
  const active = p.plan === "active";
  const c = t.subscriptionPage.launch;
  const Title = p.embedded ? "h2" : "h1";

  return (
    <div data-testid="subscription-screen">
      <Title className="text-[32px] leading-tight">{t.subscriptionPage.title}</Title>

      <section
        id={SUBSCRIPTION_ANCHOR}
        aria-label={t.subscriptionPage.title}
        className="mb-8 mt-5 max-w-[720px] scroll-mt-20"
      >
        {active && (
          <div className="rounded-lg border border-border bg-card p-4 sm:p-5">
            <div className="flex items-center gap-2 text-[15px] font-semibold">
              <CreditCard className="size-4 shrink-0 text-brand" aria-hidden="true" />
              {c.active}
            </div>
            {p.subscriptionExpiresAt && (
              <SubscriptionUntil expiresAt={p.subscriptionExpiresAt} now={p.now} className="mt-3" />
            )}
            <p className="mt-3 text-sm text-muted-foreground">{c.existingBilling}</p>
          </div>
        )}
        <LaunchSubscriptions active={active} />
      </section>
    </div>
  );
}

function LaunchSubscriptions({ active }: { active: boolean }) {
  const t = useT();
  const { lang } = useLang();
  const c = t.subscriptionPage.launch;
  const [offers, setOffers] = useState<{ backings: string | null; full: string | null } | null>(
    null,
  );
  useEffect(() => {
    let current = true;
    if (!active && lang === "ru")
      void import("@/lib/manual-plans.functions")
        .then((api) => api.getManualPlans())
        .then((result) => {
          if (current) setOffers(result);
        })
        .catch(() => {});
    return () => {
      current = false;
    };
  }, [active, lang]);
  const links = !active && lang === "ru" ? offers : null;
  const selling = links?.backings || links?.full;
  return (
    <section data-testid="launch-subscriptions" aria-label={c.title} className="mb-8 max-w-[720px]">
      <h3 className="text-[20px] font-semibold">{c.title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {selling
          ? "Подписка продлевается автоматически каждый месяц. Укажи почту от кабинета xReels. Доступ подключаем вручную после проверки оплаты."
          : active
            ? null
            : c.pending}
      </p>
      <div className="mt-4 grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2">
        {(["backings", "full"] as const).map((id) => (
          <article
            key={id}
            data-testid={"launch-plan-" + id}
            className={"min-w-0 rounded-xl border bg-card p-4 sm:p-5 " + (id === "backings" ? "border-emerald-500 ring-1 ring-emerald-500/40 shadow-sm" : "border-border")}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-[16px] font-semibold">{c[id]}</h4>
                {id === "backings" && (
                  <span data-testid="best-seller-badge" className="inline-flex items-center rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
                    {c.bestSeller}
                  </span>
                )}
              </div>
              {!active && !links?.[id] && (id === "full" || selling) && (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-1 text-xs font-medium">
                  <Lock className="size-3" aria-hidden="true" />
                  {c.later}
                </span>
              )}
            </div>
            {lang === "ru" ? (
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <span className="whitespace-nowrap font-display text-[30px] font-bold leading-tight">
                  {LAUNCH_SUBSCRIPTION_RUB[id]}
                </span>
                <span className="text-sm font-medium text-muted-foreground">
                  {t.paywall.perMonth}
                </span>
              </p>
            ) : (
              <p className="mt-3 text-sm font-semibold">
                {INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE}
              </p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              {id === "backings" ? c.backingsTagline : c.fullTagline}
            </p>
            <ul className="mt-4 list-disc space-y-1.5 pl-4 text-sm">
              {(id === "backings"
                ? c.backingsIncludes
                : [...c.fullIncludes, c.credits(FULL_MONTHLY_CREDITS)]
              ).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            {links?.[id] && (
              <a
                href={links[id] ?? undefined}
                rel="noopener noreferrer"
                target="_blank"
                className="mt-4 block w-full rounded-xl bg-foreground px-4 py-3 text-center text-background"
              >
                Оформить за {LAUNCH_SUBSCRIPTION_RUB[id]}/мес
              </a>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
