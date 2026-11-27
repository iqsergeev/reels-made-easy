import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  REFERRAL_REWARD_PERCENT,
  REF_TTL_DAYS,
  formatRub,
  markClickTracked,
  maskEmail,
  parseReferralHistory,
  referralRewardKopecks,
  shouldTrackClick,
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

  it("builds the link and counts 20% of a payment, to the kopeck", () => {
    expect(referralLink("https://trygrowig.com/", "abcd1234")).toBe("https://trygrowig.com/?ref=abcd1234");
    expect(REFERRAL_REWARD_PERCENT).toBe(20);
    expect(referralReward(1590)).toBe(318);
    expect(referralRewardKopecks(1590)).toBe(31_800);
    expect(referralReward(600)).toBe(120);
    expect(referralReward(999.99)).toBe(200);
    expect(referralRewardKopecks(999.99)).toBe(20_000);
    expect(referralReward(19.38)).toBe(3.88);
    expect(referralReward(1590, 50)).toBe(795);
    expect(referralReward(-1)).toBe(0);
    expect(referralReward(Number.NaN)).toBe(0);
    expect(formatRub(318)).toBe("318 ₽");
    expect(formatRub(1590.5)).toBe("1 590,50 ₽");
  });

  it("treats an empty summary as no referral link and reads clicks, earned and percent", () => {
    expect(parseReferralSummary([])).toBeNull();
    expect(parseReferralSummary(null)).toBeNull();
    expect(parseReferralSummary([{ code: "abcd1234", invited: "2", paid: 1, balance: "318.00", currency: "RUB" }])).toEqual({
      code: "abcd1234", invited: 2, paid: 1, balance: 318, currency: "RUB", clicks: 0, earned: 318, percent: 20,
    });
    expect(
      parseReferralSummary([
        { code: "abcd1234", invited: 3, paid: 1, balance: "318.00", currency: "RUB", clicks: "7", earned: "318.00", reward_percent: 20 },
      ]),
    ).toMatchObject({ clicks: 7, earned: 318, percent: 20 });
  });

  it("masks the friend's email and sorts earnings newest first", () => {
    expect(maskEmail("IQsergeev@Gmail.com")).toBe("iq***@gmail.com");
    expect(maskEmail("a@b.ru")).toBe("a***@b.ru");
    expect(maskEmail("broken")).toBe("***");
    expect(maskEmail(null)).toBe("***");
    const rows = parseReferralHistory([
      { created_at: "2026-11-01T10:00:00Z", reward_amount: "318.00", payment_amount: "1590.00", currency: "RUB", event_type: "payment.success", friend: "iq***@gmail.com" },
      { created_at: "2026-12-01T10:00:00Z", reward_amount: 318, payment_amount: 1590, currency: "RUB", event_type: "subscription.recurring.payment.success", friend: "iq***@gmail.com" },
      { created_at: null, reward_amount: 1 },
      { created_at: "2026-12-02T10:00:00Z", reward_amount: 10, friend: "full@email.com" },
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ at: "2026-12-02T10:00:00Z", friend: "***" });
    expect(rows[1]).toMatchObject({ kind: "renewal", amount: 318, payment: 1590 });
    expect(rows[2]).toMatchObject({ kind: "first", friend: "iq***@gmail.com" });
    expect(parseReferralHistory("nope")).toEqual([]);
  });

  it("counts a link visit once per browser and code", () => {
    const s = memory();
    expect(shouldTrackClick(s, "abcd1234")).toBe(true);
    markClickTracked(s, "abcd1234");
    expect(shouldTrackClick(s, "abcd1234")).toBe(false);
    expect(shouldTrackClick(s, "zzzz9999")).toBe(true);
  });
});

describe("migration 0049: referral link for everyone, 20%", () => {
  const sql = readFileSync("drizzle/migrations/0049_referral_everyone.sql", "utf8");
  it("gives every profile a code and defaults new links to 20%", () => {
    expect(sql).toMatch(/ALTER COLUMN reward_percent SET DEFAULT 20/);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.ensure_referrer\(p_uid uuid\)/);
    expect(sql).toMatch(/FOR u IN SELECT id FROM auth\.users WHERE email IS NOT NULL LOOP\s+PERFORM public\.ensure_referrer/);
    expect(sql).toMatch(/COALESCE\(v_percent, 20\)/);
    // Ручные строки (0023) свой процент не теряют.
    expect(sql).not.toMatch(/UPDATE public\.referrers SET reward_percent/);
  });
  it("keeps accrual idempotent per payment and refuses self-referral", () => {
    expect(sql).toMatch(/ON CONFLICT \(payment_id\) DO NOTHING/);
    expect(sql).toMatch(/IF v_referrer = v_uid THEN RETURN 'self'/);
    expect(sql).toMatch(/round\(round\(p_amount, 2\) \* v_percent \/ 100\.0, 2\)/);
  });
  it("lets the client only read its own data; writes are server-only", () => {
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.referral_summary\(\) TO authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.referral_history\(\) TO authenticated/);
    expect(sql).toMatch(/WHERE e\.referrer_user_id = auth\.uid\(\)/);
    expect(sql).toMatch(/'\*\*\*@'/);
    for (const fn of ["ensure_referrer\\(uuid\\)", "track_referral_click\\(text\\)", "record_referral_earning\\(text, text, text, numeric, text\\)"]) {
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn} FROM PUBLIC, anon, authenticated`));
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn} TO service_role`));
    }
  });
  it("follows 0048 in the journal", () => {
    const journal = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8")) as {
      entries: { idx: number; tag: string; when: number }[];
    };
    const i = journal.entries.findIndex((e) => e.tag === "0049_referral_everyone");
    expect(journal.entries[i]).toMatchObject({ idx: 49 });
    expect(journal.entries[i - 1]!.tag).toBe("0048_chat_reset_epoch");
    expect(journal.entries[i]!.when).toBeGreaterThan(journal.entries[i - 1]!.when);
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

  it("a repeated webhook passes the same payment id, so the database accrues once", async () => {
    const recorded = new Map<string, number>();
    const store = async (p: { paymentId: string; amount: number }) => {
      if (recorded.has(p.paymentId)) return "duplicate";
      recorded.set(p.paymentId, referralReward(p.amount));
      return "recorded";
    };
    for (let i = 0; i < 3; i++) {
      const s = setup(payment, i === 0 ? "applied" : "duplicate_or_older");
      s.onPaid.mockImplementation(store);
      expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    }
    expect([...recorded.entries()]).toEqual([[contractId, 318]]);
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
