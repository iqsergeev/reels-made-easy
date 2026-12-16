import { z } from "zod";
import {
  V2_PLANS,
  quoteV2Upgrade,
  type BillingPeriod,
  type UpgradeQuote,
  type V2PaidPlan,
} from "./billing-v2-policy";

const stableId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/u);
const time = z.number().int().min(0).max(8_640_000_000_000_000);
const stamp = z.string().datetime({ offset: true });
const kopecks = z.number().int().positive().max(499_000);
const settled = z.object({
  amount: z.number().positive(),
  currency: z.literal("RUB"),
});
const documentedInvoice = z.object({
  id: z.string().uuid(),
  type: z.literal("SUBSCRIPTION_RENEWAL"),
  status: z.literal("COMPLETED"),
  receipt: settled,
  parentInvoice: z.object({ id: z.string().uuid() }),
  subscriptionDetails: z.object({ expiredAt: stamp }),
});
const documentedSubscription = z.object({
  id: z.string().uuid(),
  periodicity: z.literal("MONTHLY"),
  subscriptionStatus: z.literal("ACTIVE"),
  expiredAt: stamp,
  recurrentPayments: z
    .array(settled.extend({ id: z.string().uuid(), datetime: stamp, status: z.string() }))
    .max(1_000),
});

/**
 * Read-only review of the public LavaTop documentation's two response shapes.
 * Call with independently retrieved/sanitized evidence, never with webhook or
 * browser data. The real provider read APIs are deliberately NOT wired here.
 * Even a match is only a subset: this must not be used as entitlement proof.
 */
export function observeDocumentedLavaTopRenewal(
  expected: {
    invoiceId: string;
    parentContractId: string;
    plan: V2PaidPlan;
    nowMs: number;
  },
  rawInvoice: unknown,
  rawSubscription: unknown,
) {
  const invoice = documentedInvoice.safeParse(rawInvoice);
  const contract = documentedSubscription.safeParse(rawSubscription);
  if (!invoice.success || !contract.success || !time.safeParse(expected.nowMs).success)
    return { kind: "unverified" } as const;

  const bill = invoice.data;
  const subscription = contract.data;
  const paidThroughMs = Date.parse(bill.subscriptionDetails.expiredAt);
  const matched = subscription.recurrentPayments.filter((row) => row.id === bill.id);
  const charge = matched[0];
  const amountKopecks = V2_PLANS[expected.plan].monthlyKopecks;
  if (
    bill.id !== expected.invoiceId ||
    bill.parentInvoice.id !== expected.parentContractId ||
    bill.id === bill.parentInvoice.id ||
    subscription.id !== expected.parentContractId ||
    !time.safeParse(paidThroughMs).success ||
    paidThroughMs !== Date.parse(subscription.expiredAt) ||
    bill.receipt.amount * 100 !== amountKopecks ||
    matched.length !== 1 ||
    !charge ||
    charge.status !== "COMPLETED" ||
    charge.amount * 100 !== amountKopecks
  )
    return { kind: "unverified" } as const;

  // Invoice datetime is documented as executed-at OR created-at. Use only a
  // separately matching recurrentPayments.datetime from the subscription read.
  const paidAtMs = Date.parse(charge.datetime);
  if (!time.safeParse(paidAtMs).success || paidAtMs > expected.nowMs || paidAtMs >= paidThroughMs)
    return { kind: "unverified" } as const;

  return {
    kind: "observed_subset",
    invoiceId: bill.id,
    parentContractId: bill.parentInvoice.id,
    observedChargeId: charge.id,
    paidAtMs,
    paidThroughMs,
    amountKopecks,
    stillRequired: [
      "sandbox_isolation",
      "stable_offer_id",
      "invoice_period_bounds",
      "renewal_cadence",
    ],
  } as const;
}

const bounds = z.object({ startMs: time, endMs: time }).strict();
const parentState = z
  .object({
    accountRef: stableId,
    contractId: stableId,
    offerId: stableId,
    paidPeriod: bounds,
    nextChargeAtMs: time,
    nextChargeKopecks: kopecks,
    currency: z.literal("RUB"),
    recurring: z.literal("active_monthly"),
  })
  .strict();
const independentUpgradeEvidence = z
  .object({
    // Internal test contract, not claims about fields or methods supported by LavaTop.
    before: parentState,
    after: parentState,
    beforeReadAtMs: time,
    afterReadAtMs: time,
    activeRecurringContractIds: z.array(stableId).length(1),
    topUp: z
      .object({
        kind: z.literal("one_time"),
        status: z.literal("paid"),
        accountRef: stableId,
        providerOrderRef: stableId,
        transactionId: stableId,
        offerId: stableId,
        paidAtMs: time,
        amountKopecks: kopecks,
        currency: z.literal("RUB"),
      })
      .strict(),
  })
  .strict();

type ExpectedSameContractUpgrade = {
  accountRef: string;
  contractId: string;
  basicOfferId: string;
  fullOfferId: string;
  topUpOrderRef: string;
  topUpOfferId: string;
  currentPaymentId: string;
  quote: UpgradeQuote;
  nowMs: number;
};
const samePeriod = (a: BillingPeriod, b: BillingPeriod) =>
  a.startMs === b.startMs && a.endMs === b.endMs;

/**
 * Offline acceptance fixture for the two independent proofs we would require
 * before connecting an upgrade. It cannot change a plan or approve a provider,
 * even with an input that satisfies every shape and cross-check.
 */
export function reviewSameContractProRata(
  expected: ExpectedSameContractUpgrade,
  rawEvidence: unknown,
) {
  const evidence = independentUpgradeEvidence.safeParse(rawEvidence);
  if (!evidence.success)
    return { kind: "unverified", reason: "missing_independent_evidence" } as const;
  const { before, after, beforeReadAtMs, afterReadAtMs, activeRecurringContractIds, topUp } =
    evidence.data;
  const { quote } = expected;
  const recomputed = quoteV2Upgrade(
    { cohort: "v2", plan: "basic", period: quote.period },
    quote.quotedAtMs,
    quote.validUntilMs,
  );
  if (
    !time.safeParse(expected.nowMs).success ||
    !recomputed ||
    expected.nowMs >= quote.period.endMs ||
    quote.amountKopecks !== recomputed.amountKopecks ||
    quote.credits !== recomputed.credits ||
    new Set([expected.basicOfferId, expected.fullOfferId, expected.topUpOfferId]).size !== 3
  )
    return { kind: "unverified", reason: "quote_mismatch" } as const;
  if (
    topUp.accountRef !== expected.accountRef ||
    topUp.providerOrderRef !== expected.topUpOrderRef ||
    topUp.transactionId === expected.currentPaymentId ||
    topUp.transactionId === expected.contractId ||
    topUp.offerId !== expected.topUpOfferId ||
    topUp.paidAtMs < quote.quotedAtMs ||
    topUp.paidAtMs >= quote.validUntilMs ||
    topUp.paidAtMs > expected.nowMs ||
    topUp.amountKopecks !== quote.amountKopecks
  )
    return { kind: "unverified", reason: "top_up_mismatch" } as const;
  if (
    before.accountRef !== expected.accountRef ||
    after.accountRef !== expected.accountRef ||
    before.contractId !== expected.contractId ||
    after.contractId !== expected.contractId ||
    activeRecurringContractIds[0] !== expected.contractId ||
    before.offerId !== expected.basicOfferId ||
    after.offerId !== expected.fullOfferId ||
    before.nextChargeKopecks !== V2_PLANS.basic.monthlyKopecks ||
    after.nextChargeKopecks !== V2_PLANS.full.monthlyKopecks ||
    !samePeriod(before.paidPeriod, quote.period) ||
    !samePeriod(after.paidPeriod, quote.period) ||
    before.nextChargeAtMs !== quote.period.endMs ||
    after.nextChargeAtMs !== before.nextChargeAtMs ||
    beforeReadAtMs < quote.period.startMs ||
    beforeReadAtMs > quote.quotedAtMs ||
    afterReadAtMs < topUp.paidAtMs ||
    afterReadAtMs > expected.nowMs
  )
    return { kind: "unverified", reason: "same_contract_schedule_mismatch" } as const;

  return {
    kind: "shape_matches_review_contract",
    oneTimeKopecks: quote.amountKopecks,
    proratedCredits: quote.credits,
    samePaidThroughMs: quote.period.endMs,
    monthRenewalKopecks: V2_PLANS.full.monthlyKopecks,
  } as const;
}
