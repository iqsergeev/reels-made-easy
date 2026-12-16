/**
 * Isolated policy for the new xReels tariff cohort. Not imported by live billing.
 * All prices are RUB kopecks. Times are integer UTC epoch milliseconds.
 */
export const V2_PLANS = {
  free: { monthlyKopecks: 0, monthlyCredits: 0 },
  basic: { monthlyKopecks: 169_000, monthlyCredits: 0 },
  full: { monthlyKopecks: 499_000, monthlyCredits: 2_500 },
} as const;

export const TRIAL_BACKED_REELS = 5;

export type V2PaidPlan = "basic" | "full";
export type V2Plan = keyof typeof V2_PLANS;
export type BillingPeriod = { readonly startMs: number; readonly endMs: number };

export type BillingAccount =
  | { readonly cohort: "legacy" }
  | { readonly cohort: "v2"; readonly plan: "free" }
  | { readonly cohort: "v2"; readonly plan: V2PaidPlan; readonly period: BillingPeriod };

function validTime(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

function validPeriod(period: BillingPeriod): boolean {
  return validTime(period.startMs) && validTime(period.endMs) && period.endMs > period.startMs;
}

function activeIn(period: BillingPeriod, time: number): boolean {
  return validPeriod(period) && validTime(time) && time >= period.startMs && time < period.endMs;
}

/**
 * Only successfully delivered trial renders permanently count. Pending renders reserve a slot
 * until they succeed or fail. Inputs must be distinct server-side counts, not client claims.
 */
export function remainingTrialReels(successful: number, reserved = 0): number {
  if (
    !Number.isSafeInteger(successful) ||
    !Number.isSafeInteger(reserved) ||
    successful < 0 ||
    reserved < 0
  )
    return 0;
  return Math.max(0, TRIAL_BACKED_REELS - successful - reserved);
}

export function canReserveTrialReels(
  successful: number,
  reserved: number,
  requested: number,
): boolean {
  return (
    Number.isSafeInteger(requested) &&
    requested > 0 &&
    requested <= remainingTrialReels(successful, reserved)
  );
}

/** Legacy accounts stay on their existing plan, irrespective of expiry or the new prices. */
export function resolveV2Rights(
  account: BillingAccount,
  nowMs: number,
  trial: { successful: number; reserved: number },
) {
  if (account.cohort === "legacy") return { cohort: "legacy" } as const;

  const plan = account.plan !== "free" && activeIn(account.period, nowMs) ? account.plan : "free";
  return {
    cohort: "v2",
    plan,
    backedReels:
      plan === "free" ? remainingTrialReels(trial.successful, trial.reserved) : "unlimited",
    monthlyCreditCap: V2_PLANS[plan].monthlyCredits,
    showCreditBalance: plan === "full",
    canUseCreditGeneration: plan === "full",
  } as const;
}

export type UpgradeQuote = {
  readonly period: BillingPeriod;
  readonly quotedAtMs: number;
  readonly validUntilMs: number;
  readonly amountKopecks: number;
  readonly credits: number;
};

/** Round positive fractions half up with integer math: no float drift or early truncation of days. */
function prorate(value: number, remainingMs: number, periodMs: number): number {
  return Number(
    (BigInt(value) * BigInt(remainingMs) * 2n + BigInt(periodMs)) / (BigInt(periodMs) * 2n),
  );
}

/**
 * Freeze both amounts when showing a quote. Production must persist this quote, including
 * its term and expiry, on the checkout intent before accepting the payment.
 */
export function quoteV2Upgrade(
  account: BillingAccount,
  nowMs: number,
  validUntilMs: number,
): UpgradeQuote | null {
  if (account.cohort !== "v2" || account.plan !== "basic" || !activeIn(account.period, nowMs))
    return null;
  if (!validTime(validUntilMs) || validUntilMs <= nowMs || validUntilMs > account.period.endMs)
    return null;
  const period = { ...account.period };
  const remainingMs = period.endMs - nowMs;
  const periodMs = period.endMs - period.startMs;
  const amountKopecks = prorate(
    V2_PLANS.full.monthlyKopecks - V2_PLANS.basic.monthlyKopecks,
    remainingMs,
    periodMs,
  );
  // If the remainder is less than half a kopeck, don't create an unpayable zero-cost invoice.
  if (amountKopecks === 0) return null;
  return {
    period,
    quotedAtMs: nowMs,
    validUntilMs,
    amountKopecks,
    credits: prorate(V2_PLANS.full.monthlyCredits, remainingMs, periodMs),
  };
}

type MatchedPayment = {
  /** Stable transaction/invoice ID from the payment provider, not a notification delivery ID. */
  readonly paymentId: string;
  readonly confirmedPaidAtMs: number;
  readonly amountKopecks: number;
  readonly currency: string;
};

/**
 * Trusted inputs ONLY: verified paid invoice + trusted account/contract/offer match.
 * Store term boundaries and upgrade quote server-side; never derive either from callback parameters.
 */
export type V2Payment =
  | (MatchedPayment & {
      readonly kind: "start" | "renewal";
      readonly plan: V2PaidPlan;
      readonly period: BillingPeriod;
    })
  | (MatchedPayment & { readonly kind: "upgrade"; readonly quote: UpgradeQuote });

export type V2PaymentDecision =
  | { readonly kind: "duplicate" | "legacy" | "invalid" | "conflict" | "not_yet_effective" }
  | {
      readonly kind: "apply";
      readonly account: Extract<BillingAccount, { cohort: "v2"; period: BillingPeriod }>;
      /** Unique ledger identity. Persist atomically with the period and new credit package. */
      readonly paymentId: string;
      /** Replace the package, don't add to an old balance. */
      readonly creditPackage: { readonly balance: number; readonly periodEndMs: number };
    };

function samePeriod(a: BillingPeriod, b: BillingPeriod): boolean {
  return a.startMs === b.startMs && a.endMs === b.endMs;
}

/**
 * The caller must lock the account and look up paymentRecorded in the same DB transaction
 * that inserts its unique receipt, changes the term and replaces the credit package.
 * This pure transition does not itself persist a receipt or call Lava.
 */
export function decideV2Payment(input: {
  readonly account: BillingAccount;
  readonly payment: V2Payment;
  readonly paymentRecorded: boolean;
  readonly nowMs: number;
}): V2PaymentDecision {
  const { account, payment, paymentRecorded, nowMs } = input;
  if (account.cohort === "legacy") return { kind: "legacy" };
  if (paymentRecorded) return { kind: "duplicate" };
  if (
    !payment.paymentId.trim() ||
    payment.currency !== "RUB" ||
    !validTime(nowMs) ||
    !validTime(payment.confirmedPaidAtMs) ||
    payment.confirmedPaidAtMs > nowMs
  ) {
    return { kind: "invalid" };
  }
  const apply = (plan: V2PaidPlan, period: BillingPeriod, balance: number): V2PaymentDecision => ({
    kind: "apply",
    account: { cohort: "v2", plan, period: { ...period } },
    paymentId: payment.paymentId,
    creditPackage: { balance, periodEndMs: period.endMs },
  });

  if (payment.kind === "upgrade") {
    if (account.plan !== "basic" || !samePeriod(account.period, payment.quote.period))
      return { kind: "conflict" };
    if (!activeIn(account.period, nowMs)) return { kind: "conflict" };
    const quote = quoteV2Upgrade(account, payment.quote.quotedAtMs, payment.quote.validUntilMs);
    if (
      !quote ||
      payment.amountKopecks !== quote.amountKopecks ||
      payment.quote.amountKopecks !== quote.amountKopecks ||
      payment.quote.credits !== quote.credits ||
      payment.confirmedPaidAtMs < quote.quotedAtMs ||
      payment.confirmedPaidAtMs >= quote.validUntilMs
    )
      return { kind: "invalid" };
    return apply("full", account.period, quote.credits);
  }

  if (
    !validPeriod(payment.period) ||
    payment.amountKopecks !== V2_PLANS[payment.plan].monthlyKopecks
  ) {
    return { kind: "invalid" };
  }
  if (payment.kind === "start") {
    // Rejoining after a lapse can start a clean term; never replace an active contract.
    if (account.plan !== "free" && payment.period.startMs < account.period.endMs)
      return { kind: "conflict" };
  } else if (account.plan !== payment.plan || account.period.endMs !== payment.period.startMs) {
    return { kind: "conflict" };
  }
  // Verified early renewals must wait for the next period; persist the pending verified
  // payment separately and do not mark it applied before its period is effective.
  if (nowMs < payment.period.startMs && payment.kind === "renewal")
    return { kind: "not_yet_effective" };
  if (!activeIn(payment.period, nowMs)) return { kind: "conflict" };
  if (payment.kind === "start" && payment.confirmedPaidAtMs < payment.period.startMs)
    return { kind: "invalid" };
  return apply(payment.plan, payment.period, V2_PLANS[payment.plan].monthlyCredits);
}
