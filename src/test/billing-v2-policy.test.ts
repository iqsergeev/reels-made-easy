import { describe, expect, it } from "vitest";
import {
  canReserveTrialReels,
  decideV2Payment,
  quoteV2Upgrade,
  remainingTrialReels,
  resolveV2Rights,
  V2_PLANS,
  type BillingAccount,
  type V2Payment,
  type V2PaymentDecision,
} from "@/lib/billing-v2-policy";

const startMs = Date.parse("2026-04-01T10:00:00Z");
const endMs = Date.parse("2026-05-01T10:00:00Z");
const nextMs = Date.parse("2026-06-01T10:00:00Z");
const middleMs = startMs + (endMs - startMs) / 2;
const period = { startMs, endMs };
const basic = { cohort: "v2", plan: "basic", period } as const;
const full = { cohort: "v2", plan: "full", period } as const;
const free = { cohort: "v2", plan: "free" } as const;
const legacy = { cohort: "legacy" } as const;
const trial = { successful: 1, reserved: 2 };

function applied(decision: V2PaymentDecision) {
  expect(decision.kind).toBe("apply");
  if (decision.kind !== "apply") throw new Error("expected applied payment");
  return decision;
}

describe("billing v2: plans and entitlements", () => {
  it("starts free with zero credits, no balance badge and five trial renders", () => {
    expect(resolveV2Rights(free, startMs, { successful: 0, reserved: 0 })).toEqual({
      cohort: "v2",
      plan: "free",
      backedReels: 5,
      monthlyCreditCap: 0,
      showCreditBalance: false,
      canUseCreditGeneration: false,
    });
  });
  it("reserves only available slots and returns a failed attempt's slot", () => {
    expect(canReserveTrialReels(3, 1, 1)).toBe(true);
    expect(canReserveTrialReels(3, 1, 2)).toBe(false);
    expect(canReserveTrialReels(3, 0, 2)).toBe(true);
    expect(canReserveTrialReels(4, 1, 1)).toBe(false);
    expect(canReserveTrialReels(5, 0, 1)).toBe(false);
    expect(remainingTrialReels(6, 0)).toBe(0);
    expect(canReserveTrialReels(1, -1, 1)).toBe(false);
    expect(canReserveTrialReels(0, 0, 1.5)).toBe(false);
  });
  it("keeps basic and full separate and expires exactly at the term boundary", () => {
    expect(V2_PLANS.basic.monthlyKopecks).toBe(169_000);
    expect(V2_PLANS.full.monthlyKopecks).toBe(499_000);
    expect(resolveV2Rights(basic, middleMs, trial)).toMatchObject({
      plan: "basic",
      backedReels: "unlimited",
      monthlyCreditCap: 0,
      showCreditBalance: false,
      canUseCreditGeneration: false,
    });
    expect(resolveV2Rights(full, middleMs, trial)).toMatchObject({
      plan: "full",
      backedReels: "unlimited",
      monthlyCreditCap: 2500,
      showCreditBalance: true,
      canUseCreditGeneration: true,
    });
    expect(resolveV2Rights(full, endMs, trial)).toMatchObject({
      plan: "free",
      backedReels: 2,
      monthlyCreditCap: 0,
      showCreditBalance: false,
    });
  });
  it("delegates legacy permissions without converting the account", () => {
    expect(resolveV2Rights(legacy, endMs, trial)).toEqual({ cohort: "legacy" });
    expect(quoteV2Upgrade(legacy, middleMs, endMs)).toBeNull();
  });
});

describe("billing v2: verified payments", () => {
  const renewalPeriod = { startMs: endMs, endMs: nextMs };
  const recurring: V2Payment = {
    kind: "renewal",
    plan: "full",
    period: renewalPeriod,
    paymentId: "verified-regular-invoice",
    amountKopecks: 499_000,
    currency: "RUB",
    confirmedPaidAtMs: endMs,
  };
  const initial: V2Payment = {
    kind: "start",
    plan: "basic",
    period,
    paymentId: "verified-initial-invoice",
    amountKopecks: 169_000,
    currency: "RUB",
    confirmedPaidAtMs: startMs,
  };

  it("opens basic without a credit package and does not replace an active contract", () => {
    const next = applied(
      decideV2Payment({ account: free, payment: initial, paymentRecorded: false, nowMs: startMs }),
    );
    expect(next.account).toEqual(basic);
    expect(next.creditPackage).toEqual({ balance: 0, periodEndMs: endMs });
    expect(
      decideV2Payment({
        account: full,
        payment: initial,
        paymentRecorded: false,
        nowMs: startMs,
      }),
    ).toEqual({ kind: "conflict" });
  });

  it("uses the full 4,990 ₽ price and a fresh package of 2,500 at regular renewal", () => {
    const next = applied(
      decideV2Payment({ account: full, payment: recurring, paymentRecorded: false, nowMs: endMs }),
    );
    expect(next.account).toEqual({ ...full, period: renewalPeriod });
    expect(next.creditPackage).toEqual({ balance: 2500, periodEndMs: nextMs });
    expect(
      decideV2Payment({
        account: full,
        payment: { ...recurring, amountKopecks: 169_000 },
        paymentRecorded: false,
        nowMs: endMs,
      }),
    ).toEqual({ kind: "invalid" });
  });

  it("defers an early renewal and applies the same verified invoice when the new term starts", () => {
    const payment = { ...recurring, confirmedPaidAtMs: endMs - 20_000 };
    expect(
      decideV2Payment({
        account: full,
        payment,
        paymentRecorded: false,
        nowMs: endMs - 1000,
      }),
    ).toEqual({ kind: "not_yet_effective" });
    expect(
      applied(
        decideV2Payment({
          account: full,
          payment,
          paymentRecorded: false,
          nowMs: endMs,
        }),
      ).creditPackage.balance,
    ).toBe(2500);
  });

  it("never moves legacy customers into v2, even if a new invoice is presented", () => {
    expect(
      decideV2Payment({
        account: legacy,
        payment: recurring,
        paymentRecorded: false,
        nowMs: nextMs,
      }),
    ).toEqual({ kind: "legacy" });
  });

  it("a webhook retry with the same verified invoice doesn't grant another package", () => {
    let account: BillingAccount = full;
    let balance = 20;
    const receipts = new Set<string>();
    const deliver = (payment: V2Payment) => {
      const decision = decideV2Payment({
        account,
        payment,
        paymentRecorded: receipts.has(payment.paymentId),
        nowMs: endMs,
      });
      if (decision.kind === "apply") {
        receipts.add(decision.paymentId);
        account = decision.account;
        balance = decision.creditPackage.balance;
      }
      return decision.kind;
    };
    expect(deliver(recurring)).toBe("apply");
    expect(balance).toBe(2500);
    balance -= 3;
    expect(deliver({ ...recurring })).toBe("duplicate");
    expect(deliver({ ...recurring, paymentId: "a-different-invoice-for-the-same-term" })).toBe(
      "conflict",
    );
    expect(balance).toBe(2497);
    expect(receipts.size).toBe(1);
  });

  it("charges only the unused fraction of the price difference and keeps the original renewal date", () => {
    const quote = quoteV2Upgrade(basic, middleMs, middleMs + 120_000)!;
    expect(quote).toMatchObject({ period, amountKopecks: 165_000, credits: 1250 });
    const payment: V2Payment = {
      kind: "upgrade",
      paymentId: "verified-upgrade-invoice",
      amountKopecks: quote.amountKopecks,
      currency: "RUB",
      confirmedPaidAtMs: middleMs + 30_000,
      quote,
    };
    const next = applied(
      decideV2Payment({
        account: basic,
        payment,
        paymentRecorded: false,
        nowMs: middleMs + 45_000,
      }),
    );
    expect(next.account).toEqual(full);
    expect(next.creditPackage).toEqual({ balance: 1250, periodEndMs: endMs });
    expect(
      decideV2Payment({
        account: basic,
        payment: { ...payment, confirmedPaidAtMs: quote.validUntilMs },
        paymentRecorded: false,
        nowMs: quote.validUntilMs,
      }),
    ).toEqual({ kind: "invalid" });
    expect(
      decideV2Payment({
        account: basic,
        payment: { ...payment, amountKopecks: 164_999 },
        paymentRecorded: false,
        nowMs: middleMs + 45_000,
      }),
    ).toEqual({ kind: "invalid" });
    expect(
      decideV2Payment({
        account: basic,
        payment: { ...payment, currency: "USD" },
        paymentRecorded: false,
        nowMs: middleMs + 45_000,
      }),
    ).toEqual({ kind: "invalid" });
    expect(
      decideV2Payment({
        account: basic,
        payment: { ...payment, quote: { ...quote, credits: 2500 } },
        paymentRecorded: false,
        nowMs: middleMs + 45_000,
      }),
    ).toEqual({ kind: "invalid" });
  });

  it("rounds kopecks and credits separately without truncating partial days", () => {
    const tiny = { ...basic, period: { startMs: 100, endMs: 164 } };
    expect(quoteV2Upgrade(tiny, 163, 164)).toMatchObject({ amountKopecks: 5156, credits: 39 });
    const creditHalf = { ...basic, period: { startMs: 100, endMs: 108 } };
    expect(quoteV2Upgrade(creditHalf, 107, 108)).toMatchObject({
      amountKopecks: 41_250,
      credits: 313,
    });
    const kopeckHalf = { ...basic, period: { startMs: 0, endMs: 64 } };
    expect(quoteV2Upgrade(kopeckHalf, 60, 64)).toMatchObject({
      amountKopecks: 20_625,
      credits: 156,
    });
    const exactHalf = { ...basic, period: { startMs: 0, endMs: 32 } };
    expect(quoteV2Upgrade(exactHalf, 31, 32)).toMatchObject({ amountKopecks: 10_313, credits: 78 });
    expect(quoteV2Upgrade(basic, endMs - 1, endMs)).toBeNull();
  });
});
