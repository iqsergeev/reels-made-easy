import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  REF_TTL_DAYS,
  formatRub,
  normalizeRefCode,
  parseReferralSummary,
  readRefCode,
  refCodeFromCookie,
  refCodeFromSearch,
  referralLink,
  referralReward,
  saveRefCode,
} from "@/lib/referral";
import { handleLavaWebhook, paidAmount, paidCurrency } from "@/lib/lava-webhook.server";

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("referral helpers", () => {
  it("accepts only short latin codes, case-insensitive", () => {
    expect(normalizeRefCode(" ABcd1234 ")).toBe("abcd1234");
    expect(normalizeRefCode("ab")).toBeNull();
    expect(normalizeRefCode("abc-1234")).toBeNull();
    expect(normalizeRefCode("<script>")).toBeNull();
    expect(refCodeFromSearch("?utm=x&ref=Abcd1234")).toBe("abcd1234");
    expect(refCodeFromSearch("?ref=")).toBeNull();
  });

  it("keeps the code until signup within the TTL", () => {
    const s = memory();
    const t0 = Date.UTC(2026, 10, 17);
    saveRefCode(s, "abcd1234", t0);
    expect(readRefCode(s, t0 + 86_400_000)).toBe("abcd1234");
    expect(readRefCode(s, t0 + (REF_TTL_DAYS + 1) * 86_400_000)).toBeNull();
    expect(refCodeFromCookie("a=1; reels_ref=abcd1234; b=2")).toBe("abcd1234");
  });

  it("builds the link and counts 50% of a payment", () => {
    expect(referralLink("https://trygrowig.com/", "abcd1234")).toBe("https://trygrowig.com/?ref=abcd1234");
    expect(referralReward(1590)).toBe(795);
    expect(referralReward(999.99)).toBe(500);
    expect(referralReward(-1)).toBe(0);
    expect(formatRub(795)).toBe("795 ₽");
    expect(formatRub(1590.5)).toBe("1 590,50 ₽");
  });

  it("treats an empty summary as no referral link", () => {
    expect(parseReferralSummary([])).toBeNull();
    expect(parseReferralSummary(null)).toBeNull();
    expect(parseReferralSummary([{ code: "abcd1234", invited: "2", paid: 1, balance: "795.00", currency: "RUB" }])).toEqual({
      code: "abcd1234", invited: 2, paid: 1, balance: 795, currency: "RUB",
    });
  });
});

describe("migration 0023", () => {
  const sql = readFileSync("drizzle/migrations/0023_referrals.sql", "utf8");
  it("is off by default, keyed by email, with RLS on every table", () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.referrers/);
    expect(sql).toMatch(/INSERT INTO public\.referrers \(email\)/);
    for (const t of ["referrers", "referrals", "referral_earnings"]) {
      expect(sql).toMatch(new RegExp(`ALTER TABLE public\\.${t} ENABLE ROW LEVEL SECURITY`));
    }
    expect(sql).toMatch(/REVOKE ALL ON public\.referrers, public\.referrals, public\.referral_earnings FROM anon, authenticated/);
  });
  it("forbids self-referral and double accrual per payment", () => {
    expect(sql).toMatch(/CHECK \(referred_user_id <> referrer_user_id\)/);
    expect(sql).toMatch(/RETURN 'self'/);
    expect(sql).toMatch(/payment_id text NOT NULL UNIQUE/);
    expect(sql).toMatch(/ON CONFLICT \(payment_id\) DO NOTHING/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.record_referral_earning\(text, text, text, numeric, text\) TO service_role/);
  });
  it("follows 0022 in the journal", () => {
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string; when: number }[];
    };
    const i = journal.entries.findIndex((e) => e.tag === "0023_referrals");
    expect(journal.entries[i]).toMatchObject({ idx: 23 });
    expect(journal.entries[i - 1]!.tag).toBe("0022_batch_skipped_sources");
    expect(journal.entries[i]!.when).toBeGreaterThan(journal.entries[i - 1]!.when);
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
      email: "buyer@example.com", paymentId: contractId, eventType: "payment.success", amount: 1590, currency: "RUB",
    });
    expect(s.apply.mock.invocationCallOrder[0]).toBeLessThan(s.onPaid.mock.invocationCallOrder[0]!);
  });

  it("also records renewals and webhook retries (the database ignores duplicates)", async () => {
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
