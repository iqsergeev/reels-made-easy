import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { handleLavaWebhook, paidAmount, paidCurrency } from "@/lib/lava-webhook.server";
import { REFERRAL_CONFIG } from "@/lib/referral-config";
import {
  REF_TTL_DAYS,
  REFERRAL_REWARD_PERCENT,
  firstPaymentReward,
  formatRub,
  normalizeEmailForReferral,
  normalizeRefCode,
  parseReferralHistory,
  parseReferralSummary,
  referralLink,
  referralReward,
  referralRewardKopecks,
  shouldTrackClick,
  markClickTracked,
  deviceId,
} from "@/lib/referral";

describe("referral helpers", () => {
  it("normalizes codes and builds the invite link", () => {
    expect(normalizeRefCode(" AbCd1234 ")).toBe("abcd1234");
    expect(normalizeRefCode("!!")).toBeNull();
    expect(referralLink("https://xreels.fun/", "abcd1234")).toBe("https://xreels.fun/?ref=abcd1234");
  });

  it("keeps cookie TTL and percent from the shared config", () => {
    expect(REF_TTL_DAYS).toBe(REFERRAL_CONFIG.cookieDays);
    expect(REFERRAL_REWARD_PERCENT).toBe(REFERRAL_CONFIG.rewardPercent);
    expect(REFERRAL_CONFIG.rewardPercent).toBe(15);
    expect(REFERRAL_CONFIG.holdDays).toBe(14);
    expect(REFERRAL_CONFIG.minPaymentRub).toBe(500);
  });

  it("computes the base 15% of 1590 ₽ as 238,50 ₽", () => {
    expect(referralReward(1590)).toBe(238.5);
    expect(referralRewardKopecks(1590)).toBe(23_850);
    expect(firstPaymentReward({ eventType: "payment.success", amount: 1590, currency: "RUB", alreadyRewarded: false })).toBe(238.5);
  });

  it("accrues only the first subscription payment above the minimum", () => {
    expect(firstPaymentReward({ eventType: "subscription.recurring.payment.success", amount: 1590, currency: "RUB", alreadyRewarded: false })).toBe(0);
    expect(firstPaymentReward({ eventType: "payment.success", amount: 1590, currency: "RUB", alreadyRewarded: true })).toBe(0);
    expect(firstPaymentReward({ eventType: "payment.success", amount: 100, currency: "RUB", alreadyRewarded: false })).toBe(0);
    expect(firstPaymentReward({ eventType: "payment.success", amount: 1590, currency: "USD", alreadyRewarded: false })).toBe(0);
  });

  it("treats plus-aliases and gmail dots as the same person", () => {
    expect(normalizeEmailForReferral("B.L.O.G.G.E.R+x@googlemail.com")).toBe("blogger@gmail.com");
    expect(normalizeEmailForReferral("blogger@gmail.com")).toBe("blogger@gmail.com");
    expect(normalizeEmailForReferral("friend+1@ya.ru")).toBe("friend@yandex.ru");
  });

  it("parses the v2 summary and history with hold status", () => {
    expect(
      parseReferralSummary([
        { code: "abcd1234", clicks: 7, invited: 3, paid: 1, hold: "318.00", available: 0, review: 0, earned: "318.00", reversed: 0, reward_percent: 20 },
      ]),
    ).toEqual({
      code: "abcd1234", clicks: 7, invited: 3, paid: 1, hold: 318, available: 0, review: 0, earned: 318, currency: "RUB", percent: 20, rewardRecurring: false,
    });
    expect(
      parseReferralHistory([
        { created_at: "2026-12-11T10:00:00Z", amount: 318, payment_amount: 1590, currency: "RUB", status: "hold", hold_until: "2026-12-25T10:00:00Z", friend: "fr***@yandex.ru" },
      ]),
    ).toEqual([
      { at: "2026-12-11T10:00:00Z", amount: 318, payment: 1590, friend: "fr***@yandex.ru", status: "hold", holdUntil: "2026-12-25T10:00:00Z", recurring: false },
    ]);
    expect(formatRub(318)).toBe("318 ₽");
  });

  it("tracks one click and one device id per browser", () => {
    const s = new Map<string, string>();
    const kv = { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => void s.set(k, v), removeItem: (k: string) => void s.delete(k) };
    expect(shouldTrackClick(kv, "abcd1234")).toBe(true);
    markClickTracked(kv, "abcd1234");
    expect(shouldTrackClick(kv, "abcd1234")).toBe(false);
    expect(deviceId(kv, () => "device-1")).toBe("device-1");
    expect(deviceId(kv, () => "device-2")).toBe("device-1");
  });
});

describe("migration 0087: first payment, append-only ledger, anti-fraud", () => {
  const sql = readFileSync("drizzle/migrations/0087_referral_first_payment_ledger.sql", "utf8");
  it("creates an append-only ledger with first-payment-only accrual", () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.referral_ledger/);
    expect(sql).toMatch(/referral_ledger_append_only/);
    expect(sql).toMatch(/BEFORE UPDATE OR DELETE ON public\.referral_ledger/);
    expect(sql).toMatch(/BEFORE TRUNCATE ON public\.referral_ledger/);
    expect(sql).toMatch(/referral_ledger_one_accrual_per_friend/);
    expect(sql).toMatch(/referral_ledger_one_accrual_per_payment/);
    expect(sql).toMatch(/IF p_event_type IS DISTINCT FROM 'payment\.success' THEN RETURN 'not_first'/);
    expect(sql).toMatch(/DROP FUNCTION IF EXISTS public\.record_referral_earning/);
  });
  it("blocks self-referral by alias and device and keeps caps", () => {
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.referral_norm_email/);
    expect(sql).toMatch(/RETURN 'self_device'/);
    expect(sql).toMatch(/RETURN 'ip_limit'/);
    expect(sql).toMatch(/RETURN 'device_limit'/);
    expect(sql).toMatch(/RETURN 'referrer_limit'/);
    expect(sql).toMatch(/array_append\(v_flags, 'daily_cap'\)/);
    expect(sql).toMatch(/array_append\(v_flags, 'monthly_cap'\)/);
    expect(sql).toMatch(/hold_until/);
  });
  it("lets the client only read; writes go through service_role", () => {
    expect(sql).toMatch(/GRANT SELECT, INSERT ON public\.referral_ledger TO service_role/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.claim_referral_v2/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.record_referral_first_payment/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.reverse_referral_accrual/);
  });
  it("follows 0086 in the journal", () => {
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string; when: number }[];
    };
    const i = journal.entries.findIndex((e) => e.tag === "0087_referral_first_payment_ledger");
    expect(journal.entries[i]).toMatchObject({ idx: 86 });
    expect(journal.entries[i]!.when).toBeGreaterThan(journal.entries[i - 1]!.when);
  });
});

describe("migration 0049 still ships the shared link for everyone", () => {
  const sql = readFileSync("drizzle/migrations/0049_referral_everyone.sql", "utf8");
  it("gives every profile a code and defaults new links to 20%", () => {
    expect(sql).toMatch(/ALTER COLUMN reward_percent SET DEFAULT 20/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.ensure_referrer\(p_uid uuid\)/);
  });
});

describe("lava webhook referral accrual", () => {
  const contractId = "32a8f412-2b99-408e-9682-2995971c26fc";
  const expires = "2026-12-11T09:48:00Z";
  const payment = {
    eventType: "payment.success", contractId, buyer: { email: "buyer@example.com" },
    status: "subscription-active", timestamp: "2026-11-11T09:48:00Z", amount: 1590, currency: "RUB",
  };
  function setup(body: unknown, applied = "applied") {
    const apply = vi.fn().mockResolvedValue(applied);
    const onPaid = vi.fn().mockResolvedValue("recorded");
    const fetchInvoice = vi.fn().mockResolvedValue(Response.json({
      status: "COMPLETED", buyer: { email: "buyer@example.com" }, subscriptionStatus: "ACTIVE",
      subscriptionDetails: { expiredAt: expires },
    }));
    const request = new Request("https://example.com/api/public/lava-webhook", {
      method: "POST", headers: { "X-Api-Key": "k" }, body: JSON.stringify(body),
    });
    return { request, deps: { webhookKey: "k", apiKey: "a", fetchInvoice, apply, onPaid }, apply, onPaid };
  }

  it("records the payment after access is granted, keyed by contractId", async () => {
    const s = setup(payment);
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.apply).toHaveBeenCalledOnce();
    expect(s.onPaid).toHaveBeenCalledWith({
      email: "buyer@example.com", paymentId: contractId, eventType: "payment.success", amount: 1590, currency: "RUB", paidAt: payment.timestamp,
    });
    expect(s.apply.mock.invocationCallOrder[0]).toBeLessThan(s.onPaid.mock.invocationCallOrder[0]!);
  });

  it("still forwards renewals to onPaid (the database returns not_first)", async () => {
    const s = setup({ ...payment, eventType: "subscription.recurring.payment.success" }, "duplicate_or_older");
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.onPaid).toHaveBeenCalledWith(expect.objectContaining({ eventType: "subscription.recurring.payment.success" }));
  });

  it("skips accrual for cancellations, one-time purchases, missing amount and unknown buyers", async () => {
    for (const [body, applied] of [
      [{ eventType: "subscription.cancelled", contractId, buyer: payment.buyer, cancelledAt: payment.timestamp, willExpireAt: expires }, "applied"],
      [{ ...payment, status: "completed" }, "applied"],
      [{ ...payment, amount: undefined }, "applied"],
      [payment, "user_not_found"],
    ] as const) {
      const s = setup(body, applied);
      await handleLavaWebhook(s.request, s.deps);
      expect(s.onPaid).not.toHaveBeenCalled();
    }
  });

  it("a repeated webhook passes the same payment id, so the database accrues once", async () => {
    const recorded = new Map<string, number>();
    const store = async (p: { paymentId: string; amount: number; eventType: string; currency: string }) => {
      const reward = firstPaymentReward({ eventType: p.eventType, amount: p.amount, currency: p.currency, alreadyRewarded: recorded.has(p.paymentId) });
      if (reward === 0) return "not_first";
      if (recorded.has(p.paymentId)) return "duplicate";
      recorded.set(p.paymentId, reward);
      return "recorded";
    };
    for (let i = 0; i < 3; i++) {
      const s = setup(payment, i === 0 ? "applied" : "duplicate_or_older");
      s.onPaid.mockImplementation(store);
      expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    }
    expect([...recorded.entries()]).toEqual([[contractId, 238.5]]);
  });

  it("never changes the webhook answer when accrual fails", async () => {
    const s = setup(payment);
    s.onPaid.mockRejectedValue(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(err).toHaveBeenCalledWith("referral earning failed");
    err.mockRestore();
  });

  it("parses amount and currency defensively", () => {
    expect(paidAmount("1590.00")).toBe(1590);
    expect(paidAmount("abc")).toBeNull();
    expect(paidAmount(0)).toBeNull();
    expect(paidCurrency("rub")).toBe("RUB");
    expect(paidCurrency(undefined)).toBe("RUB");
    expect(paidCurrency("EUR")).toBe("EUR");
  });
});

describe("персональные продления в сводке и истории", () => {
  it("читает reward_recurring и is_recurring", () => {
    expect(parseReferralSummary([{ code: "abcd1234", reward_percent: 30, reward_recurring: true }])?.rewardRecurring).toBe(true);
    expect(parseReferralSummary([{ code: "abcd1234", reward_percent: 20 }])?.rewardRecurring).toBe(false);
    const h = parseReferralHistory([
      { created_at: "2026-12-21T10:00:00Z", amount: 300, payment_amount: 1000, status: "hold", friend: "bb***@mail.ru", is_recurring: true },
      { created_at: "2026-12-20T10:00:00Z", amount: 300, payment_amount: 1000, status: "hold", friend: "aa***@mail.ru", is_recurring: false },
    ]);
    expect(h.map((x) => x.recurring)).toEqual([true, false]);
  });
});
