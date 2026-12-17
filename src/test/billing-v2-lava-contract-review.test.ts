import { describe, expect, it } from "vitest";
import {
  observeDocumentedLavaTopRenewal,
  reviewSameContractProRata,
} from "@/lib/billing-v2-lava-contract-review";
import { quoteV2Upgrade, type V2PaidPlan } from "@/lib/billing-v2-policy";

const parent = "709c1924-3731-4f15-9c16-0792b49615fd";
const invoiceId = "871ec559-732a-4f3d-b8c7-6d484b7213b5";
const paidAtMs = Date.parse("2026-03-01T10:00:00Z");
const paidThroughMs = Date.parse("2026-03-31T10:00:00Z");
const nowMs = paidAtMs + 1_000;
const iso = (ms: number) => new Date(ms).toISOString();
function documentedReads(plan: V2PaidPlan = "full") {
  const receipt = { amount: plan === "basic" ? 1_690 : 4_990, currency: "RUB" };
  return {
    expected: { invoiceId, parentContractId: parent, plan, nowMs },
    invoice: {
      id: invoiceId,
      type: "SUBSCRIPTION_RENEWAL",
      status: "COMPLETED",
      receipt,
      datetime: "2026-02-28T15:00:00Z", // Provider's invoice datetime may be creation.
      product: { name: "Synthetic Subscription", offer: "Full" }, // Label, NOT stable ID.
      parentInvoice: { id: parent },
      subscriptionDetails: { expiredAt: iso(paidThroughMs) },
    },
    contract: {
      id: parent,
      subscriptionStatus: "ACTIVE",
      periodicity: "MONTHLY",
      expiredAt: iso(paidThroughMs),
      recurrentPayments: [
        { ...receipt, status: "COMPLETED", id: invoiceId, datetime: iso(paidAtMs) },
      ],
    },
  };
}

describe("LavaTop OpenAPI readback review, not provider authorization", () => {
  it.each(["basic", "full"] as const)(
    "checks documented RUB %s renewal without inventing fields",
    (plan) => {
      const { expected, invoice, contract } = documentedReads(plan);
      expect(observeDocumentedLavaTopRenewal(expected, invoice, contract)).toEqual({
        kind: "observed_subset",
        invoiceId,
        parentContractId: parent,
        observedChargeId: invoiceId,
        paidAtMs,
        paidThroughMs,
        amountKopecks: plan === "basic" ? 169_000 : 499_000,
        stillRequired: [
          "sandbox_isolation",
          "stable_offer_id",
          "invoice_period_bounds",
          "renewal_cadence",
        ],
      });
    },
  );
  it("does not construct payable proof from signed-elsewhere events, receipts or a response with aliases", () => {
    const { expected, invoice, contract } = documentedReads();
    const [charge] = contract.recurrentPayments;
    for (const [incomingInvoice, incomingContract] of [
      [
        {
          eventType: "subscription.recurring.payment.success",
          contractId: invoiceId,
          amount: 4990,
        },
        contract,
      ],
      [{ ...invoice, type: "INVOICE" }, contract],
      [{ ...invoice, type: "SUBSCRIPTION_FIRST_INVOICE" }, contract],
      [{ ...invoice, id: parent }, contract],
      [{ ...invoice, status: "NEW" }, contract],
      [{ ...invoice, parentInvoice: undefined }, contract],
      [{ ...invoice, status: "FAILED" }, contract],
      [{ ...invoice, receipt: { amount: 4990 } }, contract],
      [{ ...invoice, receipt: { amount: 4990, currency: "USD" } }, contract],
      [{ ...invoice, receipt: { amount: 1690, currency: "RUB" } }, contract],
      [invoice, { ...contract, id: invoiceId }],
      [invoice, { ...contract, subscriptionStatus: "CANCELLED" }],
      [invoice, { ...contract, periodicity: "ONE_TIME" }],
      [invoice, { ...contract, expiredAt: iso(paidThroughMs + 86_400_000) }],
      [invoice, { ...contract, recurrentPayments: [] }],
      [invoice, { ...contract, recurrentPayments: [charge, charge] }],
      [invoice, { ...contract, recurrentPayments: [{ ...charge, id: parent }] }],
      [invoice, { ...contract, recurrentPayments: [{ ...charge, status: "FAILED" }] }],
      [invoice, { ...contract, recurrentPayments: [{ ...charge, amount: 1690 }] }],
      [invoice, { ...contract, recurrentPayments: [{ ...charge, datetime: iso(nowMs + 1) }] }],
    ]) {
      expect(observeDocumentedLavaTopRenewal(expected, incomingInvoice, incomingContract)).toEqual({
        kind: "unverified",
      });
    }
  });
  it("never promotes injected supposed offer, dates or sandbox flags into trusted proof", () => {
    const { expected, invoice, contract } = documentedReads();
    expect(
      observeDocumentedLavaTopRenewal(
        expected,
        { ...invoice, stableOfferId: "guess", periodStartMs: nowMs, sandbox: true },
        contract,
      ),
    ).toMatchObject({
      kind: "observed_subset",
      stillRequired: expect.arrayContaining([
        "stable_offer_id",
        "invoice_period_bounds",
        "sandbox_isolation",
      ]),
    });
  });
});

function proRataFixture() {
  const period = {
    startMs: Date.parse("2026-04-01T09:00:00Z"),
    endMs: Date.parse("2026-05-01T09:00:00Z"),
  };
  const middle = (period.endMs + period.startMs) / 2;
  const quote = quoteV2Upgrade({ cohort: "v2", plan: "basic", period }, middle, middle + 60_000)!;
  const expected = {
    accountRef: "account-a",
    contractId: "existing-basic-contract",
    basicOfferId: "offer-basic",
    fullOfferId: "offer-full",
    topUpOrderRef: "order-upgrade-one",
    topUpOfferId: "offer-top-up",
    currentPaymentId: "already-paid-base",
    quote,
    nowMs: middle + 30_000,
  };
  const before = {
    accountRef: expected.accountRef,
    contractId: expected.contractId,
    offerId: expected.basicOfferId,
    paidPeriod: { ...period },
    nextChargeAtMs: period.endMs,
    nextChargeKopecks: 169_000,
    currency: "RUB",
    recurring: "active_monthly",
  };
  const evidence = {
    before,
    after: {
      ...before,
      offerId: expected.fullOfferId,
      nextChargeKopecks: 499_000,
    },
    beforeReadAtMs: middle - 1_000,
    afterReadAtMs: middle + 5_000,
    activeRecurringContractIds: [expected.contractId],
    topUp: {
      kind: "one_time",
      status: "paid",
      accountRef: expected.accountRef,
      providerOrderRef: expected.topUpOrderRef,
      transactionId: "paid-upgrade-one",
      offerId: expected.topUpOfferId,
      paidAtMs: middle + 1_000,
      amountKopecks: quote.amountKopecks,
      currency: "RUB",
    },
  };
  return { expected, evidence };
}
describe("Basic → Full: pro-rata checkout and same contract schedule must independently match", () => {
  it("rehearses the exact halfway contract (1650 ₽, 1250 credits, same paid-through)", () => {
    const { expected, evidence } = proRataFixture();
    expect(reviewSameContractProRata(expected, evidence)).toEqual({
      kind: "shape_matches_review_contract",
      oneTimeKopecks: 165_000,
      proratedCredits: 1_250,
      samePaidThroughMs: expected.quote.period.endMs,
      monthRenewalKopecks: 499_000,
    });
  });
  it("requires both a separate top-up and a verified schedule; purchase or price edit alone is rejected", () => {
    const { expected, evidence } = proRataFixture();
    for (const patch of [
      { after: undefined },
      { topUp: undefined },
      { activeRecurringContractIds: undefined },
    ]) {
      expect(reviewSameContractProRata(expected, { ...evidence, ...patch })).toMatchObject({
        kind: "unverified",
        reason: "missing_independent_evidence",
      });
    }
    for (const patch of [
      { offerId: expected.basicOfferId, nextChargeKopecks: 169_000 },
      { offerId: expected.basicOfferId },
      { nextChargeKopecks: 169_000 },
      { contractId: "parallel-contract" },
      { paidPeriod: { ...evidence.after.paidPeriod, endMs: evidence.after.paidPeriod.endMs + 1 } },
      { nextChargeAtMs: evidence.after.nextChargeAtMs + 1 },
      { accountRef: "another-user" },
    ]) {
      expect(
        reviewSameContractProRata(expected, {
          ...evidence,
          after: { ...evidence.after, ...patch },
        }),
      ).toMatchObject({
        kind: "unverified",
        reason: "same_contract_schedule_mismatch",
      });
    }
    expect(
      reviewSameContractProRata(expected, {
        ...evidence,
        activeRecurringContractIds: [expected.contractId, "parallel-contract"],
      }),
    ).toMatchObject({ kind: "unverified" });
    expect(
      reviewSameContractProRata(expected, {
        ...evidence,
        afterReadAtMs: evidence.topUp.paidAtMs - 1,
      }),
    ).toMatchObject({ kind: "unverified", reason: "same_contract_schedule_mismatch" });
  });
  it("rejects expired, over/underpaid, foreign, reused or non-RUB top-ups and recomputes the quote", () => {
    const { expected, evidence } = proRataFixture();
    for (const patch of [
      { paidAtMs: expected.quote.validUntilMs },
      { amountKopecks: evidence.topUp.amountKopecks - 1 },
      { amountKopecks: evidence.topUp.amountKopecks + 1 },
      { providerOrderRef: "other-order" },
      { offerId: expected.fullOfferId },
      { accountRef: "another-user" },
      { transactionId: expected.currentPaymentId },
      { transactionId: expected.contractId },
    ]) {
      expect(
        reviewSameContractProRata(expected, {
          ...evidence,
          topUp: { ...evidence.topUp, ...patch },
        }),
      ).toMatchObject({
        kind: "unverified",
        reason: "top_up_mismatch",
      });
    }
    expect(
      reviewSameContractProRata(expected, {
        ...evidence,
        topUp: { ...evidence.topUp, currency: "EUR" },
      }),
    ).toMatchObject({ kind: "unverified" });
    expect(
      reviewSameContractProRata(
        { ...expected, quote: { ...expected.quote, credits: 2500 } },
        evidence,
      ),
    ).toMatchObject({ kind: "unverified", reason: "quote_mismatch" });
  });
});
