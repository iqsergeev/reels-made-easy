import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { getVerifiedBackingsCheckoutAvailability, startVerifiedBackingsCheckout } from "@/lib/verified-backings-checkout.functions";
import { navigateToVerifiedLavaCheckout } from "@/lib/verified-backings-redirect";
import { CreditCard, Lock } from "lucide-react";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { useT } from "@/lib/cabinet-i18n";
import { SUBSCRIPTION_ANCHOR } from "@/lib/profile-sections";
import type { Plan } from "@/lib/plan";
import { useLang } from "@/lib/i18n";
import { FULL_MONTHLY_CREDITS, INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE, LAUNCH_SUBSCRIPTION_RUB } from "@/lib/production-launch";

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
 * Дату окончания показывает отдельно от каталога. Счёт только после явного подтверждения.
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
              <SubscriptionUntil
                expiresAt={p.subscriptionExpiresAt}
                now={p.now}
                className="mt-3"
              />
            )}
            <p className="mt-3 text-sm text-muted-foreground">{c.existingBilling}</p>
          </div>
        )}
        <LaunchSubscriptions basicEligible={!active && Boolean(p.email)} checkoutOwner={p.email} />
      </section>
    </div>
  );
}

function LaunchSubscriptions({ basicEligible, checkoutOwner }: { basicEligible: boolean; checkoutOwner: string | null }) {
  const t = useT();
  const { lang } = useLang();
  const c = t.subscriptionPage.launch;
  const [basicOpen, setBasicOpen] = useState(false);
  const mayReadBasic = lang === "ru" && basicEligible;
  useEffect(() => setBasicOpen(false), [mayReadBasic, checkoutOwner]);
  return (
    <section data-testid="launch-subscriptions" aria-label={c.title} className="mb-8 max-w-[720px]">
      <h3 className="text-[20px] font-semibold">{c.title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{mayReadBasic && basicOpen ? c.basicOpen : c.pending}</p>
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
              <p className="mt-3 text-sm font-semibold">{INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE}</p>
            )}
            <ul className="mt-4 list-disc space-y-1 pl-4 text-sm">
              {(id === "backings" ? c.backingsIncludes : [...c.fullIncludes, c.credits(FULL_MONTHLY_CREDITS)])
                .map((item) => <li key={item}>{item}</li>)}
            </ul>
            {id === "backings" && mayReadBasic && (
              <BasicCheckout key={checkoutOwner} onAvailability={setBasicOpen} />
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

/** Visibility is an authenticated server hint, not a local entitlement or payment receipt. */
function BasicCheckout({ onAvailability }: { onAvailability: (available: boolean) => void }) {
  const t = useT().subscriptionPage.launch;
  const availability = useServerFn(getVerifiedBackingsCheckoutAvailability);
  const checkout = useServerFn(startVerifiedBackingsCheckout);
  const [open, setOpen] = useState(false);
  const [consented, setConsented] = useState(false);
  const [state, setState] = useState<"ready" | "busy" | "uncertain" | "closed">("ready");
  const submitting = useRef(false);
  const alive = useRef(false);
  useEffect(() => {
    let current = true;
    alive.current = true;
    void availability({ data: { locale: "ru" } }).then((result) => {
      if (!current) return;
      const available = result.available === true;
      setOpen(available);
      onAvailability(available);
    }).catch(() => { /* default is closed; never link to a fallback */ });
    return () => { current = false; alive.current = false; };
    // The keyed component remounts for a different signed-in account.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onAvailability]);

  if (!open) return null;
  async function pay() {
    if (!consented || submitting.current || state !== "ready") return;
    submitting.current = true;
    setState("busy");
    try {
      const result = await checkout({ data: { locale: "ru", recurringConsent: "basic-rub-1690-monthly-v1" } });
      if (!alive.current) return;
      if (result.ok) {
        // Keep the button disabled while navigation starts.
        if (navigateToVerifiedLavaCheckout(result.paymentUrl)) return;
        setState("uncertain");
      } else {
        setState(result.error === "pending" ? "uncertain" : "closed");
      }
    } catch {
      // The authorization result may have been lost after merchant issuance.
      // Never retry automatically or open a direct storefront link.
      if (alive.current) setState("uncertain");
    }
  }

  return (
    <div className="mt-4 space-y-3 border-t border-border pt-4">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0"
          checked={consented}
          disabled={state !== "ready"}
          onChange={(event) => setConsented(event.target.checked)}
        />
        <span>{t.recurringConsent}</span>
      </label>
      <Button type="button" onClick={() => void pay()} disabled={!consented || state !== "ready"} aria-busy={state === "busy"}>
        {state === "busy" ? t.checkoutBusy : t.checkoutButton}
      </Button>
      {state === "uncertain" && <p role="alert" className="text-sm text-muted-foreground">{t.checkoutUncertain}</p>}
      {state === "closed" && <p role="alert" className="text-sm text-muted-foreground">{t.checkoutClosed}</p>}
    </div>
  );
}
