import { describe, expect, it, vi } from "vitest";
import { handleLavaWebhook } from "@/lib/lava-webhook.server";

const contractId = "32a8f412-2b99-408e-9682-2995971c26fc";
const timestamp = "2026-11-11T09:48:00Z";
const expires = "2026-12-11T09:48:00Z";
const payment = { eventType: "payment.success", contractId, buyer: { email: "buyer@example.com" }, status: "subscription-active", timestamp };
function setup(body: unknown, key = "test-webhook-key") {
  const apply = vi.fn().mockResolvedValue("applied");
  const fetchInvoice = vi.fn().mockResolvedValue(Response.json({ status: "COMPLETED", buyer: { email: "buyer@example.com" }, subscriptionStatus: "ACTIVE", subscriptionDetails: { expiredAt: expires } }));
  const request = new Request("https://example.com/api/public/lava-webhook", { method: "POST", headers: { "X-Api-Key": key }, body: JSON.stringify(body) });
  const deps = { webhookKey: "test-webhook-key", apiKey: "test-api-key", fetchInvoice, apply };
  return { request, deps, apply, fetchInvoice };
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
it.each(["xReels - Базовый","xReels - Полный доступ",null])("manual sale %s cannot grant legacy access",async offer=>{
  const s=setup(payment);
  s.fetchInvoice.mockResolvedValueOnce(Response.json({status:"COMPLETED",buyer:payment.buyer,product:{offer},subscriptionStatus:"ACTIVE",subscriptionDetails:{expiredAt:expires}}));
  const r=await handleLavaWebhook(s.request,{...s.deps,manualTiers:true});
  expect(await r.text()).toBe("Manual review");
  expect(s.apply).not.toHaveBeenCalled();
});
