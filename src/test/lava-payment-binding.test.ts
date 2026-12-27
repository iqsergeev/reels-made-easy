import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handleLavaWebhook, resolveSubscriptionExpiresAt } from "@/lib/lava-webhook.server";
import { resolveLavaBindingEmail, saveLavaCheckoutBinding } from "@/lib/lava-binding.server";
import { startManualPlanCheckout } from "@/lib/manual-plans.server";

const contractId = "aa0727ce-91ea-473c-bafa-9e4250b35906";
const parentId = "11111111-2222-4333-8444-555555555555";
const fullOffer = "3a81f78a-5075-4a1f-95cf-cd2a98124b6c";
const backingsOffer = "5116f1a4-12fb-4b7b-b0af-6f4cf4c877e0";
const productId = "cec0cfa6-6c23-494c-8c16-9d72c77e7ce0";

function makeReq(body: unknown) {
  return new Request("https://xreels.one/api/public/lava-webhook", {
    method: "POST",
    headers: { "X-Api-Key": "test-webhook-key" },
    body: JSON.stringify(body),
  });
}

describe("lava payment binding & active invoice without subscriptionDetails", () => {
  it("activates subscription and fires referral onPaid when Lava.top omits subscriptionDetails", async () => {
    const apply = vi.fn().mockResolvedValue("applied");
    const recordPurchase = vi.fn().mockResolvedValue("applied");
    const onPaid = vi.fn().mockResolvedValue(undefined);
    // Exact real payload shape returned by Lava.top GET /api/v1/invoices/{id} for ACTIVE first invoice
    const fetchInvoice = vi.fn().mockResolvedValue(
      Response.json({
        id: contractId,
        type: "ONE_TIME",
        datetime: "2026-12-27T18:52:16.174776Z",
        status: "COMPLETED",
        receipt: { amount: 4990, currency: "RUB", fee: 399.2 },
        buyer: { email: "burmaga1989@gmail.com" },
        product: { name: "Subscription iqsergeev", offer: "xReels - Полный доступ" },
        parentInvoice: { id: contractId },
        subscriptionStatus: "ACTIVE",
      }),
    );

    const res = await handleLavaWebhook(
      makeReq({
        eventType: "payment.success",
        contractId,
        buyer: { email: "burmaga1989@gmail.com" },
        status: "subscription-active",
        timestamp: "2026-12-27T18:52:23Z",
      }),
      {
        webhookKey: "test-webhook-key",
        apiKey: "test-api-key",
        manualTiers: true,
        productionOffers: { backings: backingsOffer, full: fullOffer },
        fetchInvoice,
        apply,
        recordPurchase,
        onPaid,
      },
    );

    expect(res.status).toBe(200);
    expect(apply).toHaveBeenCalledWith({
      p_email: "burmaga1989@gmail.com",
      p_status: "active",
      p_expires_at: resolveSubscriptionExpiresAt(undefined, "2026-12-27T18:52:16.174776Z"),
      p_event_at: "2026-12-27T18:52:23Z",
      p_contract_id: contractId,
    });
    expect(recordPurchase).toHaveBeenCalledWith({
      email: "burmaga1989@gmail.com",
      contractId,
      offerId: fullOffer,
      tier: "full",
    });
    expect(onPaid).toHaveBeenCalledWith({
      email: "burmaga1989@gmail.com",
      paymentId: contractId,
      eventType: "payment.success",
      amount: 4990,
      currency: "RUB",
      paidAt: "2026-12-27T18:52:23Z",
    });
  });

  it("binds subscription, purchase and 20% referral to registration account even when payer enters another email, and handles duplicate retries idempotently", async () => {
    const apply = vi.fn().mockResolvedValueOnce("applied").mockResolvedValueOnce("duplicate_or_older");
    const recordPurchase = vi.fn().mockResolvedValue("applied");
    const onPaid = vi.fn().mockResolvedValue(undefined);
    const resolveAccountEmail = vi.fn().mockResolvedValue("registered@gmail.com");
    const makeInvoice = () =>
      Response.json({
        id: contractId,
        datetime: "2026-12-27T19:00:00Z",
        status: "COMPLETED",
        receipt: { amount: 4990, currency: "RUB" },
        buyer: { email: "payer-other@mail.ru" },
        product: { offer: "xReels - Полный доступ" },
        subscriptionStatus: "ACTIVE",
      });
    const fetchInvoice = vi.fn().mockImplementation(async () => makeInvoice());

    const payload = {
      eventType: "payment.success",
      contractId,
      buyer: { email: "payer-other@mail.ru" },
      status: "subscription-active",
      timestamp: "2026-12-27T19:00:05Z",
    };

    const deps = {
      webhookKey: "test-webhook-key",
      apiKey: "test-api-key",
      manualTiers: true,
      productionOffers: { backings: backingsOffer, full: fullOffer },
      resolveAccountEmail,
      fetchInvoice,
      apply,
      recordPurchase,
      onPaid,
    };

    const first = await handleLavaWebhook(makeReq(payload), deps);
    expect(first.status).toBe(200);
    expect(resolveAccountEmail).toHaveBeenCalledWith([contractId]);
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ p_email: "registered@gmail.com" }));
    expect(recordPurchase).toHaveBeenCalledWith(expect.objectContaining({ email: "registered@gmail.com" }));
    expect(onPaid).toHaveBeenCalledWith(
      expect.objectContaining({ email: "registered@gmail.com", paymentId: contractId, amount: 4990, currency: "RUB" }),
    );

    // Duplicate retry webhook returns 200 OK cleanly
    const second = await handleLavaWebhook(makeReq(payload), deps);
    expect(second.status).toBe(200);
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it("binds one-time credit top-up to registration account when payer enters another email", async () => {
    const applyCreditTopup = vi.fn().mockResolvedValue(600);
    const resolveAccountEmail = vi.fn().mockResolvedValue("registered@gmail.com");
    const fetchInvoice = vi.fn().mockResolvedValue(
      Response.json({
        status: "COMPLETED",
        buyer: { email: "payer-other@mail.ru" },
        product: { offer: "xReels - 500 кредитов" },
        receipt: { amount: 595, currency: "RUB" },
      }),
    );

    const res = await handleLavaWebhook(
      makeReq({
        eventType: "payment.success",
        contractId,
        buyer: { email: "payer-other@mail.ru" },
        status: "completed",
        timestamp: "2026-12-27T19:10:00Z",
      }),
      {
        webhookKey: "test-webhook-key",
        apiKey: "test-api-key",
        resolveAccountEmail,
        fetchInvoice,
        apply: vi.fn(),
        creditTopupOffers: { LAVA_CREDITS_500_OFFER_ID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0500" },
        applyCreditTopup,
      },
    );

    expect(res.status).toBe(200);
    expect(applyCreditTopup).toHaveBeenCalledWith(
      expect.objectContaining({ email: "registered@gmail.com", invoiceId: contractId, credits: 500 }),
    );
  });

  it("saves and resolves checkout binding by contractId or parentContractId", async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const inMock = vi.fn().mockResolvedValue({
      data: [{ invoice_id: parentId, user_id: "user-123", account_email: "old@gmail.com" }],
      error: null,
    });
    const admin = {
      from: vi.fn().mockReturnValue({
        upsert,
        select: vi.fn().mockReturnValue({ in: inMock }),
      }),
      auth: {
        admin: {
          getUserById: vi.fn().mockResolvedValue({ data: { user: { email: "current@gmail.com" } } }),
        },
      },
    } as unknown as SupabaseClient;

    const saved = await saveLavaCheckoutBinding(admin, {
      invoiceId: parentId,
      userId: "user-123",
      accountEmail: "old@gmail.com",
      kind: "subscription",
    });
    expect(saved).toBe(true);
    expect(upsert).toHaveBeenCalledWith(
      { invoice_id: parentId, user_id: "user-123", account_email: "old@gmail.com", kind: "subscription" },
      { onConflict: "invoice_id" },
    );

    const resolved = await resolveLavaBindingEmail(admin, [contractId, parentId]);
    expect(resolved).toEqual({ userId: "user-123", email: "current@gmail.com" });
  });

  it("invokes onInvoiceCreated during startManualPlanCheckout", async () => {
    const onInvoiceCreated = vi.fn();
    const res = await startManualPlanCheckout(
      {
        plan: "full",
        origin: "https://xreels.one",
        email: "registered@gmail.com",
        expiresAt: null,
      },
      {
        env: {
          LAVA_API_KEY: "k",
          LAVA_MANUAL_PRODUCT_ID: productId,
          LAVA_BACKINGS_OFFER_ID: backingsOffer,
          LAVA_FULL_OFFER_ID: fullOffer,
          LAVA_MANUAL_SALES: "1",
          YAPING_ENABLED: "1",
        },
        loadOffers: vi.fn().mockResolvedValue([
          {
            productId,
            offerId: backingsOffer,
            productType: "SUBSCRIPTION",
            offerName: "xReels - Базовый",
            prices: [{ currency: "RUB", periodicity: "MONTHLY", amount: 1690 }],
          },
          {
            productId,
            offerId: fullOffer,
            productType: "SUBSCRIPTION",
            offerName: "xReels - Полный доступ",
            prices: [{ currency: "RUB", periodicity: "MONTHLY", amount: 4990 }],
          },
        ]),
        createInvoice: vi.fn().mockResolvedValue({
          ok: true,
          paymentUrl: "https://app.lava.top/pay/123",
          id: contractId,
          attempt: 1,
        }),
        onInvoiceCreated,
      },
    );

    expect(res).toEqual({ ok: true, paymentUrl: "https://app.lava.top/pay/123" });
    expect(onInvoiceCreated).toHaveBeenCalledWith(contractId);
  });
});
