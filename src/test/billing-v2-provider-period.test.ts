import { describe, expect, it, vi } from "vitest";
import {
  createBillingV2Recurring,
  type BillingV2RecurringRpc,
} from "@/lib/billing-v2-recurring.server";
import { isConfirmedMonthlyInterval } from "@/lib/billing-v2-provider-period";

const jan31 = Date.parse("2026-01-31T12:15:00Z");
const feb28 = Date.parse("2026-02-28T12:15:00Z");
const mar02 = Date.parse("2026-03-02T12:15:00Z");
const key = "test-key-not-a-secret-only-used-in-vitest";
function webhook() {
  return new Request("https://xreels-test.invalid/renew", {
    method: "POST",
    headers: { "X-Api-Key": key },
    body: JSON.stringify({ eventType: "invoice.renewal.paid", invoiceId: "jan-renewal" }),
  });
}
function fixture() {
  const mock = vi.fn<BillingV2RecurringRpc>().mockResolvedValue({ data: "applied", error: null });
  const base = {
    invoiceRef: "jan-renewal",
    status: "paid",
    chargeKind: "renewal_monthly",
    contractId: "existing-contract",
    paymentId: "provider-charge",
    offerId: "confirmed-full",
    amountKopecks: 499_000,
    currency: "RUB",
    periodStartMs: jan31,
    periodEndMs: mar02,
    paidAtMs: jan31 + 60_000,
  };
  const lookup = vi.fn<() => Promise<unknown>>().mockResolvedValue(base);
  const stage = createBillingV2Recurring({
    enabled: true,
    webhookKey: key,
    rpc: mock,
    provider: {
      mode: "sandbox",
      name: "sandbox-fixture",
      fetchInvoice: lookup,
      fetchContract: vi.fn(),
    },
  });
  return { stage, mock, lookup, base };
}
describe("monthly provider proof, no calendar inference", () => {
  it("uses both confirmed dates at end of January with a late confirmed charge", async () => {
    const { stage, mock, base } = fixture();
    expect((await stage.webhook(webhook())).status).toBe(200);
    expect(mock).toHaveBeenCalledWith(
      "record_billing_v2_verified_renewal",
      expect.objectContaining({
        p_start: jan31,
        p_end: mar02,
        p_paid_at: base.paidAtMs,
        p_invoice_ref: "jan-renewal",
        p_offer_id: "confirmed-full",
      }),
    );
  });

  it.each([
    { periodEndMs: feb28 },
    { periodEndMs: undefined },
    { periodStartMs: undefined },
    { paidAtMs: undefined },
  ])("doesn't fabricate a renewal from missing dates or a calendar month: %j", async (patch) => {
    const t = fixture();
    t.lookup.mockResolvedValueOnce({ ...t.base, ...patch });
    expect(await (await t.stage.webhook(webhook())).json()).toEqual({ result: "unverified" });
    expect(t.mock).not.toHaveBeenCalled();
  });

  it("validates an exact duration without supplying dates or clamping February", () => {
    expect(isConfirmedMonthlyInterval(jan31, mar02)).toBe(true);
    expect(isConfirmedMonthlyInterval(jan31, feb28)).toBe(false);
    expect(isConfirmedMonthlyInterval(jan31, NaN)).toBe(false);
  });
});
