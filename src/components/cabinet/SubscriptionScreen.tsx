import { useEffect, useState } from "react";
import { CreditCard, LoaderCircle, Lock } from "lucide-react";
import { SubscriptionUntil } from "./SubscriptionUntil";
import { OldPriceInline } from "./PriceTag";
import { useT } from "@/lib/cabinet-i18n";
import { SUBSCRIPTION_ANCHOR } from "@/lib/profile-sections";
import type { Plan } from "@/lib/plan";
import type { SubscriptionTier } from "@/lib/subscription";
import { useLang } from "@/lib/i18n";
import {
  FULL_MONTHLY_CREDITS,
  INTERNATIONAL_SUBSCRIPTION_PRICE_NOTICE,
  LAUNCH_SUBSCRIPTION_RUB,
} from "@/lib/production-launch";

export type SubscriptionScreenProps = {
  plan: Plan;
  /** Активный уровень подписки («Полный доступ» / «Базовый»). */
  subscriptionTier?: SubscriptionTier | null | undefined;
  /** Конец оплаченной подписки (только у платных). */
  subscriptionExpiresAt?: string | null;
  /** Автопродление уже отключено, но оплаченный период ещё действует. */
  autoRenewCancelled?: boolean;
  /** Сообщить кабинету, что автопродление отключено. */
  onAutoRenewCancelled?: () => void;
  /** «Продлить»: показать карточку оплаты здесь же. */
  onRenew: () => void;
  /** Платный нажал «Продлить» - показываем карточку оплаты. */
  renewing?: boolean;
  email: string | null;
  /** Сколько роликов в партии по подписке (для карточки оплаты). */
  total: number;
  /** Для скриншотов и тестов. */
  now?: Date;
  /** Встроен в «Социальные сети»: заголовок - h2, без отдельной страницы. */
  embedded?: boolean;
};

/** Берём только https-ссылку оплаты: иначе клик никуда не уводит. */
export function checkoutPaymentUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

/**
 * Блок подписки и оплаты. Живёт в «Социальных сетях» под подключением сетей.
 * Старый адрес ?section=subscription открывает этот же блок.
 * Дату окончания показывает отдельно от каталога; новый счёт не создаётся.
 */
export function SubscriptionScreen(p: SubscriptionScreenProps) {
  const t = useT();
  const { lang: screenLang } = useLang();
  const active = p.plan === "active";
  const c = t.subscriptionPage.launch;
  const Title = p.embedded ? "h2" : "h1";
  const [cancelled, setCancelled] = useState(Boolean(p.autoRenewCancelled));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");

  useEffect(() => {
    setCancelled(Boolean(p.autoRenewCancelled));
  }, [p.autoRenewCancelled]);

  async function handleCancelAutoRenew() {
    if (cancelling) return;
    setCancelError("");
    setCancelling(true);
    try {
      const api = await import("@/lib/manual-plans.functions");
      const result = await api.cancelSubscriptionAutoRenew();
      if (result.ok) {
        setCancelled(true);
        setConfirmOpen(false);
        p.onAutoRenewCancelled?.();
      } else {
        setCancelError(result.error || c.cancelFailed);
      }
    } catch {
      setCancelError(c.cancelFailed);
    }
    setCancelling(false);
  }

  return (
    <div data-testid="subscription-screen">
      <Title className="text-[32px] leading-tight">{t.subscriptionPage.title}</Title>
      <p data-testid="subscription-credits-lead" className="mt-2 max-w-[720px] text-sm text-muted-foreground">
        {screenLang === "en"
          ? "Two subscriptions and one-time credit packs. Before payment you see the amount, the period, auto-renewal and how to cancel."
          : "Две подписки и разовые пакеты кредитов. Перед оплатой ты видишь сумму, период, автопродление и как его отменить."}
      </p>

      <section
        id={SUBSCRIPTION_ANCHOR}
        aria-label={t.subscriptionPage.title}
        className="mb-8 mt-5 max-w-[720px] scroll-mt-20"
      >
        {active && (
          <div className="mb-6 rounded-lg border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2 text-[15px] font-semibold">
              <CreditCard className="size-4 shrink-0 text-brand" aria-hidden="true" />
              <span>{c.active}</span>
              {p.subscriptionTier && (
                <span
                  data-testid="active-subscription-tier-badge"
                  className="inline-flex items-center rounded-full border border-border bg-[var(--pill)] px-2.5 py-0.5 text-xs font-medium text-foreground"
                >
                  {c[p.subscriptionTier]}
                </span>
              )}
            </div>
            {p.subscriptionExpiresAt && (
              <SubscriptionUntil expiresAt={p.subscriptionExpiresAt} now={p.now} className="mt-3" />
            )}
            {p.subscriptionTier && (
              <p
                data-testid="active-subscription-summary"
                className="mt-2.5 text-sm font-medium text-foreground/90"
              >
                {p.subscriptionTier === "full"
                  ? c.activeSummaryFull(FULL_MONTHLY_CREDITS)
                  : c.activeSummaryBackings}
              </p>
            )}
            <p className="mt-3 text-sm text-muted-foreground">{c.existingBilling}</p>

            {cancelled ? (
              <div
                data-testid="autorenew-cancelled-note"
                className="mt-4 rounded-lg border border-border bg-muted px-3.5 py-2.5 text-sm text-foreground"
              >
                {c.autoRenewCancelledNote}
              </div>
            ) : confirmOpen ? (
              <div
                data-testid="cancel-autorenew-confirm"
                className="mt-4 rounded-lg border border-border bg-muted/60 p-3.5"
              >
                <p className="text-sm font-semibold text-foreground">{c.cancelConfirmTitle}</p>
                <p className="mt-1 text-sm text-muted-foreground">{c.cancelConfirmText}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="cancel-autorenew-confirm-yes"
                    disabled={cancelling}
                    onClick={() => void handleCancelAutoRenew()}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-foreground px-3.5 py-2 text-sm font-medium text-background disabled:opacity-60"
                  >
                    {cancelling && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
                    {cancelling ? c.cancelling : c.cancelConfirmYes}
                  </button>
                  <button
                    type="button"
                    data-testid="cancel-autorenew-confirm-no"
                    disabled={cancelling}
                    onClick={() => {
                      setConfirmOpen(false);
                      setCancelError("");
                    }}
                    className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-3.5 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60"
                  >
                    {c.cancelConfirmNo}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4">
                <button
                  type="button"
                  data-testid="cancel-autorenew-btn"
                  onClick={() => {
                    setCancelError("");
                    setConfirmOpen(true);
                  }}
                  className="inline-flex items-center justify-center rounded-lg border border-border bg-muted/50 px-3.5 py-2 text-sm font-medium text-foreground hover:bg-muted"
                >
                  {c.cancelAutoRenew}
                </button>
              </div>
            )}

            {cancelError && (
              <div
                role="alert"
                data-testid="cancel-autorenew-error"
                className="mt-3 rounded-lg border border-border bg-muted px-3.5 py-2.5 text-sm text-foreground"
              >
                <p>{cancelError}</p>
              </div>
            )}
          </div>
        )}
        <LaunchSubscriptions active={active} email={p.email} subscriptionTier={p.subscriptionTier} />
      </section>
    </div>
  );
}

type OffersCatalog = {
  backings: boolean;
  full: boolean;
  oneTime?: { backings: boolean; full: boolean };
};

function LaunchSubscriptions({
  active,
  email,
  subscriptionTier,
}: {
  active: boolean;
  email: string | null;
  subscriptionTier?: SubscriptionTier | null | undefined;
}) {
  const t = useT();
  const { lang } = useLang();
  const c = t.subscriptionPage.launch;
  const [offers, setOffers] = useState<OffersCatalog | null>(null);
  const [catalogReady, setCatalogReady] = useState(false);
  const [busy, setBusy] = useState<"backings" | "full" | null>(null);
  const [error, setError] = useState("");
  const [errorPlan, setErrorPlan] = useState<"backings" | "full" | null>(null);
  const [autoRenewByPlan, setAutoRenewByPlan] = useState<{ backings: boolean; full: boolean }>({
    backings: true,
    full: true,
  });

  useEffect(() => {
    let current = true;
    if (!active && lang === "ru")
      void import("@/lib/manual-plans.functions")
        .then((api) => api.getManualPlans())
        .then((result) => {
          if (!current) return;
          setOffers(result);
          setCatalogReady(true);
        })
        .catch(() => {
          if (current) setCatalogReady(true);
        });
    return () => {
      current = false;
    };
  }, [active, lang]);

  const sellingNow = !active && lang === "ru";
  const selling = sellingNow && (catalogReady ? Boolean(offers?.backings || offers?.full) : true);
  const canBuy = (id: "backings" | "full") => {
    if (!sellingNow) return false;
    // «Базовый» показываем сразу: каталог оплаты проверяется уже при клике.
    if (!catalogReady) return id === "backings";
    return Boolean(offers?.[id]);
  };
  const canChooseOneTime = (id: "backings" | "full") => Boolean(offers?.oneTime?.[id]);

  async function checkout(plan: "backings" | "full") {
    if (busy) return;
    if (!email) {
      setErrorPlan(plan);
      setError(t.paywall.errEmail);
      return;
    }
    setError("");
    setErrorPlan(plan);
    setBusy(plan);
    const useOneTime = canChooseOneTime(plan) && !autoRenewByPlan[plan];
    try {
      const api = await import("@/lib/manual-plans.functions");
      const result = await api.createManualPlanInvoice({
        data: {
          plan,
          origin: window.location.origin,
          ...(useOneTime ? { autoRenew: false } : {}),
        },
      });
      const paymentUrl = result.ok ? checkoutPaymentUrl(result.paymentUrl) : null;
      if (paymentUrl) {
        window.location.assign(paymentUrl);
        return;
      }
      setError(t.serverError(result.ok ? c.checkoutFailed : result.error));
    } catch {
      setError(c.checkoutFailed);
    }
    setBusy(null);
  }

  return (
    <section data-testid="launch-subscriptions" aria-label={c.title} className="mb-8 max-w-[720px]">
      <h3 className="text-[20px] font-semibold">{c.title}</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {selling ? c.selling : active ? null : c.pending}
      </p>
      <div className="mt-4 grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2">
        {(["backings", "full"] as const).map((id) => {
          const oneTimeReady = canChooseOneTime(id);
          const autoRenewOn = !oneTimeReady || autoRenewByPlan[id];
          return (
            <article
              key={id}
              data-testid={"launch-plan-" + id}
              className={
                "min-w-0 rounded-xl border bg-card p-4 sm:p-5 " +
                ((active && subscriptionTier === id) || (!active && id === "backings") ? "border-foreground" : "border-border")
              }
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-[16px] font-semibold">{c[id]}</h4>
                  {active && subscriptionTier === id && (
                    <span
                      data-testid={"launch-plan-current-" + id}
                      className="inline-flex items-center rounded-full border border-border bg-[var(--pill)] px-2.5 py-0.5 text-[11px] font-medium text-foreground"
                    >
                      {c.currentPlanBadge}
                    </span>
                  )}
                  {id === "backings" && !(active && subscriptionTier === "backings") && (
                    <span
                      data-testid="best-seller-badge"
                      className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-foreground"
                    >
                      {c.bestSeller}
                    </span>
                  )}
                </div>
                {!active && !canBuy(id) && (id === "full" || selling) && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-1 text-xs font-medium">
                    <Lock className="size-3" aria-hidden="true" />
                    {c.later}
                  </span>
                )}
              </div>
              {lang === "ru" ? (
                <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                  <OldPriceInline price={LAUNCH_SUBSCRIPTION_RUB[id]} className="whitespace-nowrap text-[18px]" />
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
              {canBuy(id) && (
                <>
                  {oneTimeReady ? (
                    <div className="mt-4 rounded-lg border border-border bg-muted/50 p-3">
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-foreground">
                        <input
                          type="checkbox"
                          data-testid={"launch-autorenew-toggle-" + id}
                          checked={autoRenewByPlan[id]}
                          disabled={busy !== null}
                          onChange={(e) =>
                            setAutoRenewByPlan((prev) => ({
                              ...prev,
                              [id]: e.target.checked,
                            }))
                          }
                          className="size-4 shrink-0 accent-foreground"
                        />
                        <span>{c.autoRenewCheckbox}</span>
                      </label>
                      <p
                        data-testid={"launch-autorenew-hint-" + id}
                        className="mt-1.5 text-xs leading-relaxed text-muted-foreground"
                      >
                        {autoRenewByPlan[id] ? c.autoRenewOnHint : c.autoRenewOffHint}
                      </p>
                    </div>
                  ) : (
                    <p
                      data-testid={"launch-autorenew-notice-" + id}
                      className="mt-4 rounded-lg border border-border bg-muted/50 px-3 py-2 text-xs leading-relaxed text-muted-foreground"
                    >
                      {c.autoRenewNotice}
                    </p>
                  )}
                  <button
                    type="button"
                    data-testid={"launch-checkout-" + id}
                    disabled={busy !== null}
                    onClick={() => void checkout(id)}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-foreground px-4 py-3 text-center text-background disabled:opacity-60"
                  >
                    {busy === id && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
                    {busy === id
                      ? t.paywall.opening
                      : autoRenewOn
                        ? c.checkout(LAUNCH_SUBSCRIPTION_RUB[id])
                        : c.checkoutOnce(LAUNCH_SUBSCRIPTION_RUB[id])}
                  </button>
                </>
              )}
              {error && errorPlan === id && (
                <p
                  role="alert"
                  data-testid="launch-checkout-error"
                  className="mt-3 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
            </article>
          );
        })}
      </div>
      <p
        data-testid="subscription-terms-before-payment"
        className="mt-4 rounded-xl border border-border bg-muted/40 px-3.5 py-3 text-[13px] leading-relaxed text-muted-foreground"
      >
        {lang === "en"
          ? "Before payment: the amount is on the button, the period is 1 month. With auto-renewal the subscription renews monthly; you can turn auto-renewal off anytime in this section or via the cancel link in the payment receipt email. Paid access stays until the end of the paid period."
          : "Перед оплатой: сумма указана на кнопке, период - 1 месяц. С автопродлением подписка продлевается раз в месяц; отключить автопродление можно в любой момент в этом разделе или по ссылке отмены в письме с чеком. Оплаченный доступ сохраняется до конца оплаченного периода."}
      </p>
    </section>
  );
}
