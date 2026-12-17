import { describe, expect, it, vi } from "vitest";
import { applyV2Invoice, APPLY_V2_INVOICE_RPC } from "@/lib/billing-v2-storage.server";

const paid = {
  status: "paid",
  intentId: "4c41424e-edf0-4b79-92e6-77d714359b40",
  provider: "test",
  paymentId: "charge-from-verified-invoice",
  providerOrderId: "order-from-verified-invoice",
  userId: "7c861d96-e8b7-4367-8935-7586d6aa9cb8",
  offerId: "verified-full",
  recurringContractId: "verified-contract",
  amountKopecks: 499_000,
  currency: "RUB",
  periodStartMs: 100,
  periodEndMs: 1000,
  paidAtMs: 200,
};

describe("server-only invoice adapter", () => {
  it("does not fetch an invoice or touch the database while the app gate is off", async () => {
    const verifyInvoice = vi.fn();
    const rpc = vi.fn();
    expect(await applyV2Invoice("invoice", { enabled: false, verifyInvoice, rpc })).toBe(
      "disabled",
    );
    expect(verifyInvoice).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("doesn't pass an unpaid, unverifiable or malformed invoice to the RPC", async () => {
    const rpc = vi.fn();
    for (const data of [
      null,
      { ...paid, status: "cancelled" },
      { ...paid, userId: "bad" },
      { ...paid, amountKopecks: 500_000 },
    ]) {
      expect(
        await applyV2Invoice("invoice", { enabled: true, verifyInvoice: async () => data, rpc }),
      ).toBe("unverified");
    }
    expect(
      await applyV2Invoice("invoice", {
        enabled: true,
        verifyInvoice: async () => {
          throw new Error("offline");
        },
        rpc,
      }),
    ).toBe("verification_unavailable");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("uses the verified facts, not the incoming event reference, for idempotent application", async () => {
    const verifyInvoice = vi.fn(async () => paid);
    const rpc = vi.fn(async () => ({ data: "duplicate", error: null }));
    expect(
      await applyV2Invoice("incoming-invoice-reference", { enabled: true, verifyInvoice, rpc }),
    ).toBe("duplicate");
    expect(verifyInvoice).toHaveBeenCalledWith("incoming-invoice-reference");
    expect(rpc).toHaveBeenCalledWith(APPLY_V2_INVOICE_RPC, {
      p_intent_id: paid.intentId,
      p_provider: "test",
      p_payment_id: paid.paymentId,
      p_provider_order_id: paid.providerOrderId,
      p_user_id: paid.userId,
      p_offer_id: paid.offerId,
      p_recurring_contract_id: paid.recurringContractId,
      p_amount_kopecks: paid.amountKopecks,
      p_currency: "RUB",
      p_period_start_ms: 100,
      p_period_end_ms: 1000,
      p_paid_at_ms: 200,
    });
  });

  it("reports storage failure rather than pretending an unknown result applied", async () => {
    const verifyInvoice = async () => paid;
    for (const response of [
      { data: null, error: "offline" },
      { data: "unknown", error: null },
    ]) {
      const rpc = vi.fn(async () => response);
      expect(await applyV2Invoice("invoice", { enabled: true, verifyInvoice, rpc })).toBe(
        "storage_unavailable",
      );
    }
  });
});
