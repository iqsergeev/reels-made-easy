import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  CREDIT_TOPUP_PACKS,
  configuredCreditTopupOfferId,
  creditTopupInvoiceMatchesPrice,
  creditTopupPackById,
  creditTopupPackFromOffer,
} from "@/lib/credit-topups";
import { nextCreditsState } from "@/lib/credits.server";
import { handleLavaWebhook } from "@/lib/lava-webhook.server";

const mockGetStatus = vi.fn();
const mockCreateCheckout = vi.fn();

vi.mock("@/lib/credit-topups.functions", () => ({
  getCreditTopupStatus: (...args: unknown[]) => mockGetStatus(...args),
  createCreditTopupCheckout: (...args: unknown[]) => mockCreateCheckout(...args),
}));

import { CreditTopupBlock } from "@/components/cabinet/CreditTopupBlock";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const contractId = "11111111-2222-4333-8444-555555555555";
const timestamp = "2026-12-22T18:00:00Z";
const offer500 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa500";
const offer1000 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa1000";
const offer2500 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa2500";
const offer5000 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5000";

describe("credit topup packs config", () => {
  it("defines all 5 approved packs with progressive discounts", () => {
    expect(CREDIT_TOPUP_PACKS).toHaveLength(5);
    expect(CREDIT_TOPUP_PACKS.map((p) => [p.id, p.credits, p.priceRub, p.badge])).toEqual([
      ["pack_500", 500, 1190, null],
      ["pack_1000", 1000, 2261, "-5%"],
      ["pack_2500", 2500, 5355, "-10%"],
      ["pack_5000", 5000, 10115, "-15%"],
      ["pack_10000", 10000, 19040, "-20%"],
    ]);
    expect(creditTopupPackById("pack_2500")?.envKey).toBe("LAVA_CREDITS_2500_OFFER_ID");
    expect(creditTopupPackById("unknown")).toBeNull();
  });

  it("recognizes all 4 Lava offer names (including dash/whitespace variations)", () => {
    expect(creditTopupPackFromOffer("xReels - 500 кредитов")?.id).toBe("pack_500");
    expect(creditTopupPackFromOffer("xReels - 1000 кредитов")?.id).toBe("pack_1000");
    expect(creditTopupPackFromOffer("xReels — 2500 кредитов")?.id).toBe("pack_2500");
    expect(creditTopupPackFromOffer("  xReels - 5000 кредитов  ")?.id).toBe("pack_5000");
    expect(creditTopupPackFromOffer("xReels - подписка")).toBeNull();
  });

  it("validates receipt price and RUB currency", () => {
    const pack = creditTopupPackById("pack_1000")!;
    expect(creditTopupInvoiceMatchesPrice(pack, { amount: 2261, currency: "RUB" })).toBe(true);
    expect(creditTopupInvoiceMatchesPrice(pack, { amount: "2261.00", currency: "rub" })).toBe(true);
    expect(creditTopupInvoiceMatchesPrice(pack, { amount: 1190, currency: "RUB" })).toBe(false);
    expect(creditTopupInvoiceMatchesPrice(pack, { amount: 2261, currency: "USD" })).toBe(false);
    expect(creditTopupInvoiceMatchesPrice(pack, null)).toBe(true);
  });

  it("validates UUID format for configured env offer IDs", () => {
    const env = {
      LAVA_CREDITS_500_OFFER_ID: offer500.toUpperCase(),
      LAVA_CREDITS_1000_OFFER_ID: "not-a-uuid",
    };
    expect(configuredCreditTopupOfferId("pack_500", env)).toBe(offer500);
    expect(configuredCreditTopupOfferId("pack_1000", env)).toBeNull();
    expect(configuredCreditTopupOfferId("pack_2500", env)).toBeNull();
  });
});

describe("nextCreditsState preserves topup_balance", () => {
  it("resets only monthly balance on month rollover and does not touch topup_balance", () => {
    const row = {
      user_id: "u1",
      monthly_allowance: 2500,
      balance: 120,
      topup_balance: 1500,
      period_start: "2026-12-01T00:00:00.000Z",
      period_end: "2027-01-01T00:00:00.000Z",
    };
    const next = nextCreditsState(row, 2500, new Date("2027-01-05T00:00:00Z"));
    expect(next).toEqual({
      monthly_allowance: 2500,
      balance: 2500,
      period_start: "2027-01-01T00:00:00.000Z",
      period_end: "2027-02-01T00:00:00.000Z",
    });
    expect("topup_balance" in (next ?? {})).toBe(false);
    const merged = { ...row, ...next };
    expect(merged.topup_balance).toBe(1500);
    expect(merged.balance + merged.topup_balance).toBe(4000);
  });
});

describe("handleLavaWebhook ONE_TIME credit topup", () => {
  const creditTopupOffers = {
    LAVA_CREDITS_500_OFFER_ID: offer500,
    LAVA_CREDITS_1000_OFFER_ID: offer1000,
    LAVA_CREDITS_2500_OFFER_ID: offer2500,
    LAVA_CREDITS_5000_OFFER_ID: offer5000,
  };

  function makeWebhookRequest(body: unknown) {
    return new Request("https://xreels.one/api/public/lava-webhook", {
      method: "POST",
      headers: { "X-Api-Key": "test-webhook-key" },
      body: JSON.stringify(body),
    });
  }

  it("grants credits on ONE_TIME payment.success without subscriptionDetails and never calls subscription apply", async () => {
    const apply = vi.fn().mockResolvedValue("applied");
    const applyCreditTopup = vi.fn().mockResolvedValue(3500);
    const fetchInvoice = vi.fn().mockResolvedValue(
      Response.json({
        status: "COMPLETED",
        buyer: { email: "buyer@example.com" },
        product: { offer: "xReels - 1000 кредитов" },
        receipt: { amount: 2261, currency: "RUB" },
      }),
    );

    const res = await handleLavaWebhook(
      makeWebhookRequest({
        eventType: "payment.success",
        contractId,
        buyer: { email: "buyer@example.com" },
        status: "completed",
        timestamp,
      }),
      {
        webhookKey: "test-webhook-key",
        apiKey: "test-api-key",
        fetchInvoice,
        apply,
        applyCreditTopup,
        creditTopupOffers,
      },
    );

    expect(res.status).toBe(200);
    expect(apply).not.toHaveBeenCalled();
    expect(applyCreditTopup).toHaveBeenCalledWith({
      email: "buyer@example.com",
      invoiceId: contractId,
      offerId: offer1000,
      offerName: "xReels - 1000 кредитов",
      packId: "pack_1000",
      credits: 1000,
      amountRub: 2261,
      currency: "RUB",
    });
  });

  it("is idempotent on repeated webhook delivery with same invoiceId", async () => {
    const seen = new Set<string>();
    let total = 2500;
    const applyCreditTopup = vi.fn(async (grant: { invoiceId: string; credits: number }) => {
      if (!seen.has(grant.invoiceId)) {
        seen.add(grant.invoiceId);
        total += grant.credits;
      }
      return total;
    });
    const fetchInvoice = vi.fn().mockImplementation(() =>
      Promise.resolve(
        Response.json({
          status: "COMPLETED",
          buyer: { email: "buyer@example.com" },
          product: { offer: "xReels - 500 кредитов" },
          receipt: { amount: 1190, currency: "RUB" },
        }),
      ),
    );
    const body = {
      eventType: "payment.success",
      contractId,
      buyer: { email: "buyer@example.com" },
      status: "completed",
      timestamp,
    };
    const deps = {
      webhookKey: "test-webhook-key",
      apiKey: "test-api-key",
      fetchInvoice,
      apply: vi.fn(),
      applyCreditTopup,
      creditTopupOffers,
    };

    const r1 = await handleLavaWebhook(makeWebhookRequest(body), deps);
    const r2 = await handleLavaWebhook(makeWebhookRequest(body), deps);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(total).toBe(3000);
  });

  it("rejects topup when receipt amount does not match pack price", async () => {
    const applyCreditTopup = vi.fn();
    const fetchInvoice = vi.fn().mockResolvedValue(
      Response.json({
        status: "COMPLETED",
        buyer: { email: "buyer@example.com" },
        product: { offer: "xReels - 2500 кредитов" },
        receipt: { amount: 100, currency: "RUB" },
      }),
    );

    const res = await handleLavaWebhook(
      makeWebhookRequest({
        eventType: "payment.success",
        contractId,
        buyer: { email: "buyer@example.com" },
        status: "completed",
        timestamp,
      }),
      {
        webhookKey: "test-webhook-key",
        apiKey: "test-api-key",
        fetchInvoice,
        apply: vi.fn(),
        applyCreditTopup,
        creditTopupOffers,
      },
    );

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("Manual review");
    expect(applyCreditTopup).not.toHaveBeenCalled();
  });
});

describe("CreditTopupBlock UI", () => {
  it("renders all 5 packs, reserve balance, and obeys xReels copy rules", () => {
    render(
      <CreditTopupBlock
        skipFetch
        initialCredits={{
          balance: 3000,
          allowance: 2500,
          periodEnd: "2027-01-22T00:00:00.000Z",
          monthlyBalance: 2000,
          topupBalance: 1000,
        }}
      />,
    );

    const block = screen.getByTestId("credit-topup-block");
    expect(screen.getByTestId("credit-topup-pack-pack_500")).toHaveTextContent("500 кредитов");
    expect(screen.getByTestId("credit-topup-pack-pack_1000")).toHaveTextContent("1 000 кредитов");
    expect(screen.getByTestId("credit-topup-pack-pack_2500")).toHaveTextContent("2 500 кредитов");
    expect(screen.getByTestId("credit-topup-pack-pack_5000")).toHaveTextContent("5 000 кредитов");
    expect(screen.getByTestId("credit-topup-badge-pack_1000")).toHaveTextContent("-5%");
    expect(screen.getByTestId("credit-topup-badge-pack_2500")).toHaveTextContent("-10%");
    expect(screen.getByTestId("credit-topup-badge-pack_5000")).toHaveTextContent("-15%");
    expect(screen.getByTestId("credit-topup-reserve")).toHaveTextContent("Несгораемых: 1 000");

    const text = block.textContent ?? "";
    expect(text).not.toMatch(/тариф/i);
    expect(text).not.toMatch(/[—–]/);
    expect(text).not.toMatch(/Lava.top|Supabase|Kie.ai/i);
  });

  it("shows calm notice when pack checkout is not configured yet", async () => {
    mockCreateCheckout.mockResolvedValue({ ok: false, reason: "not_configured" });
    render(<CreditTopupBlock skipFetch />);
    fireEvent.click(screen.getByTestId("credit-topup-pack-pack_500"));
    await waitFor(() => {
      expect(screen.getByTestId("credit-topup-notice")).toHaveTextContent("Оплата пакетов скоро откроется");
    });
  });
});
