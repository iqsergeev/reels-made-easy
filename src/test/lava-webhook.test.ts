import { describe, expect, it, vi } from "vitest";
import {
  handleLavaWebhook,
  invoiceMatchesProductionPrice,
  productionTierFromOffer,
} from "@/lib/lava-webhook.server";

const contractId = "32a8f412-2b99-408e-9682-2995971c26fc";
const timestamp = "2026-11-11T09:48:00Z";
const expires = "2026-12-11T09:48:00Z";
const backingsOffer = "00000000-0000-4000-8000-000000000169";
const fullOffer = "00000000-0000-4000-8000-000000000499";
const payment = { eventType: "payment.success", contractId, buyer: { email: "buyer@example.com" }, status: "subscription-active", timestamp };
const productionOffers = { backings: backingsOffer, full: fullOffer };

function setup(body: unknown, key = "test-webhook-key") {
  const apply = vi.fn().mockResolvedValue("applied");
  const recordPurchase = vi.fn().mockResolvedValue("applied");
  const fetchInvoice = vi.fn().mockResolvedValue(Response.json({ status: "COMPLETED", buyer: { email: "buyer@example.com" }, subscriptionStatus: "ACTIVE", subscriptionDetails: { expiredAt: expires } }));
  const request = new Request("https://example.com/api/public/lava-webhook", { method: "POST", headers: { "X-Api-Key": key }, body: JSON.stringify(body) });
  const deps = { webhookKey: "test-webhook-key", apiKey: "test-api-key", fetchInvoice, apply, recordPurchase, productionOffers };
  return { request, deps, apply, fetchInvoice, recordPurchase };
}

function invoice(offer: string | null, extra: Record<string, unknown> = {}) {
  return Response.json({
    status: "COMPLETED",
    buyer: payment.buyer,
    product: { offer },
    subscriptionStatus: "ACTIVE",
    subscriptionDetails: { expiredAt: expires },
    ...extra,
  });
}

describe("lava subscription webhook", () => {
  it("rejects unauthenticated events without writes", async () => {
    const s = setup(payment, "forged");
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(401);
    expect(s.apply).not.toHaveBeenCalled();
  });
  for (const eventType of ["payment.success", "subscription.recurring.payment.success"]) {
    it(`activates ${eventType} using the invoice expiration`, async () => {
      const s = setup({ ...payment, eventType });
      expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
      expect(s.apply).toHaveBeenCalledWith({ p_email: "buyer@example.com", p_status: "active", p_expires_at: expires, p_event_at: timestamp, p_contract_id: contractId });
    });
  }
  it("cancels access using the cancellation event date", async () => {
    const s = setup({ eventType: "subscription.cancelled", contractId, buyer: payment.buyer, cancelledAt: timestamp, willExpireAt: expires });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.apply).toHaveBeenCalledWith(expect.objectContaining({ p_status: "cancelled", p_event_at: timestamp }));
    expect(s.fetchInvoice).not.toHaveBeenCalled();
  });
  it("does not grant cabinet access for one-time purchases", async () => {
    const s = setup({ ...payment, status: "completed" });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.apply).not.toHaveBeenCalled();
  });
  it("rejects an invoice for a different email", async () => {
    const s = setup(payment);
    s.fetchInvoice.mockResolvedValue(Response.json({ status: "COMPLETED", buyer: { email: "other@example.com" }, subscriptionStatus: "ACTIVE", subscriptionDetails: { expiredAt: expires } }));
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(422);
    expect(s.apply).not.toHaveBeenCalled();
  });
  it("rejects invalid payloads", async () => {
    const s = setup({ ...payment, timestamp: "not-a-date" });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(400);
    expect(s.apply).not.toHaveBeenCalled();
  });
  it("acknowledges unknown event types without writes", async () => {
    const s = setup({ event_type: "refund.success" });
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
    expect(s.apply).not.toHaveBeenCalled();
  });
  it("acknowledges retries without reapplying", async () => {
    const s = setup(payment); s.apply.mockResolvedValue("duplicate_or_older");
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(200);
  });
  it("allows retries when no account matches the buyer", async () => {
    const s = setup(payment); s.apply.mockResolvedValue("user_not_found");
    expect((await handleLavaWebhook(s.request, s.deps)).status).toBe(409);
  });
});

describe("automatic activation of launch plans", () => {
  it.each([
    ["xReels - Базовый", backingsOffer, "backings", 1690],
    ["xReels - Полный доступ", fullOffer, "full", 4990],
  ] as const)("activates %s and records the matching offer", async (offer, offerId, tier, amount) => {
    const s = setup(payment);
    s.fetchInvoice.mockResolvedValueOnce(invoice(offer, { receipt: { amount, currency: "RUB" } }));
    const r = await handleLavaWebhook(s.request, { ...s.deps, manualTiers: true });
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("OK");
    expect(s.apply).toHaveBeenCalledWith({
      p_email: "buyer@example.com",
      p_status: "active",
      p_expires_at: expires,
      p_event_at: timestamp,
      p_contract_id: contractId,
    });
    expect(s.recordPurchase).toHaveBeenCalledWith({
      email: "buyer@example.com",
      contractId,
      offerId,
      tier,
    });
  });

  it("keeps the legacy subscription offer working without a new purchase row", async () => {
    const s = setup(payment);
    s.fetchInvoice.mockResolvedValueOnce(invoice("xReels - подписка"));
    const r = await handleLavaWebhook(s.request, { ...s.deps, manualTiers: true });
    expect(r.status).toBe(200);
    expect(s.apply).toHaveBeenCalledOnce();
    expect(s.recordPurchase).not.toHaveBeenCalled();
  });

  it("extends a launch plan on a recurring payment", async () => {
    const s = setup({ ...payment, eventType: "subscription.recurring.payment.success" });
    s.fetchInvoice.mockResolvedValueOnce(invoice("xReels - Базовый", { receipt: { amount: 1690, currency: "RUB" } }));
    expect((await handleLavaWebhook(s.request, { ...s.deps, manualTiers: true })).status).toBe(200);
    expect(s.apply).toHaveBeenCalledWith(expect.objectContaining({ p_status: "active", p_expires_at: expires }));
    expect(s.recordPurchase).toHaveBeenCalledWith(expect.objectContaining({ offerId: backingsOffer, tier: "backings" }));
  });

  it("is idempotent when the same paid webhook is retried", async () => {
    const s = setup(payment);
    s.fetchInvoice.mockImplementation(() => invoice("xReels - Полный доступ", { receipt: { amount: 4990, currency: "RUB" } }));
    s.apply.mockResolvedValueOnce("applied").mockResolvedValueOnce("duplicate_or_older");
    s.recordPurchase.mockResolvedValueOnce("applied").mockResolvedValueOnce("duplicate_or_older");
    expect((await handleLavaWebhook(s.request, { ...s.deps, manualTiers: true })).status).toBe(200);
    const retry = new Request("https://example.com/api/public/lava-webhook", {
      method: "POST",
      headers: { "X-Api-Key": "test-webhook-key" },
      body: JSON.stringify(payment),
    });
    expect((await handleLavaWebhook(retry, { ...s.deps, manualTiers: true })).status).toBe(200);
    expect(s.apply).toHaveBeenCalledTimes(2);
    expect(s.recordPurchase).toHaveBeenCalledTimes(2);
  });

  it("retries when the buyer has not registered yet", async () => {
    const s = setup(payment);
    s.fetchInvoice.mockResolvedValueOnce(invoice("xReels - Базовый"));
    s.apply.mockResolvedValue("user_not_found");
    expect((await handleLavaWebhook(s.request, { ...s.deps, manualTiers: true })).status).toBe(409);
    expect(s.recordPurchase).not.toHaveBeenCalled();
  });

  it.each([null, "Чужой оффер"])("keeps unknown offer %s on manual review", async (offer) => {
    const s = setup(payment);
    s.fetchInvoice.mockResolvedValueOnce(invoice(offer));
    const r = await handleLavaWebhook(s.request, { ...s.deps, manualTiers: true });
    expect(await r.text()).toBe("Manual review");
    expect(s.apply).not.toHaveBeenCalled();
    expect(s.recordPurchase).not.toHaveBeenCalled();
  });

  it("does not activate a launch plan when the invoice amount does not match", async () => {
    const s = setup(payment);
    s.fetchInvoice.mockResolvedValueOnce(invoice("xReels - Базовый", { receipt: { amount: 4990, currency: "RUB" } }));
    const r = await handleLavaWebhook(s.request, { ...s.deps, manualTiers: true });
    expect(await r.text()).toBe("Manual review");
    expect(s.apply).not.toHaveBeenCalled();
  });

  it("fails closed when the canonical offer ids are missing", async () => {
    const s = setup(payment);
    s.fetchInvoice.mockResolvedValueOnce(invoice("xReels - Полный доступ"));
    expect((await handleLavaWebhook(s.request, { ...s.deps, manualTiers: true, productionOffers: {} })).status).toBe(503);
    expect(s.apply).not.toHaveBeenCalled();
  });
});

describe("production offer matching", () => {
  it("recognises only the exact launch offer names", () => {
    expect(productionTierFromOffer(" xReels - Базовый ")).toBe("backings");
    expect(productionTierFromOffer("xReels - Полный доступ")).toBe("full");
    expect(productionTierFromOffer("xReels - подписка")).toBeNull();
  });
  it("accepts a missing receipt and rejects a mismatched ruble amount", () => {
    expect(invoiceMatchesProductionPrice("backings", null)).toBe(true);
    expect(invoiceMatchesProductionPrice("full", { amount: 4990, currency: "RUB" })).toBe(true);
    expect(invoiceMatchesProductionPrice("backings", { amount: 1690, currency: "USD" })).toBe(false);
  });
});
