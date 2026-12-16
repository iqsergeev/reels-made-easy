import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createBillingV2CheckoutHandlers,
  type BillingV2CheckoutDeps,
} from "@/lib/billing-v2-checkout.server";

describe("disabled-by-default v2 checkout/webhook entry point", () => {
  const key = "test-key-not-a-secret-only-used-in-vitest";
  const checkout = (body: unknown, init?: RequestInit) =>
    new Request("https://xreels.example.invalid/billing-v2", {
      method: "POST",
      body: JSON.stringify(body),
      ...init,
    });
  const hook = (body: unknown, auth = key) => checkout(body, { headers: { "X-Api-Key": auth } });
  function fixture(enabled?: boolean) {
    const deps = {
      ...(enabled === undefined ? {} : { enabled }),
      webhookKey: key,
      provider: {
        name: "sandbox-fake",
        mode: "sandbox" as const,
        checkoutOrigin: "https://pay.example.invalid",
        offers: { basic: "test-rub-1690", full: "test-rub-4990" },
        createInitialMonthlyOrder: vi.fn(),
        fetchInvoice: vi.fn(),
      },
      authenticate: vi.fn(async (): Promise<string> => randomUUID()),
      reserve: vi.fn(async () => ({ data: "disabled", error: null })),
      findIntent: vi.fn(),
      bind: vi.fn(),
      apply: vi.fn(),
    } satisfies BillingV2CheckoutDeps;
    return deps;
  }

  it("does not authenticate, access storage or contact a provider by default", async () => {
    const deps = fixture();
    const handlers = createBillingV2CheckoutHandlers(deps);
    expect((await handlers.checkout(checkout({ plan: "basic" }))).status).toBe(503);
    expect(
      (await handlers.webhook(hook({ eventType: "payment.success", invoiceId: "x" }))).status,
    ).toBe(503);
    expect(deps.authenticate).not.toHaveBeenCalled();
    expect(deps.reserve).not.toHaveBeenCalled();
    expect(deps.provider.fetchInvoice).not.toHaveBeenCalled();
  });

  it("fails closed for missing webhook auth and duplicate offer configuration", async () => {
    const deps = fixture(true);
    deps.provider.offers.basic = deps.provider.offers.full;
    expect(
      (await createBillingV2CheckoutHandlers(deps).checkout(checkout({ plan: "basic" }))).status,
    ).toBe(503);
    deps.provider.offers.basic = "distinct";
    deps.webhookKey = "";
    expect(
      (await createBillingV2CheckoutHandlers(deps).checkout(checkout({ plan: "basic" }))).status,
    ).toBe(503);
    expect(deps.reserve).not.toHaveBeenCalled();
  });

  it("requires verified account identity and rejects prices, upgrades and identity in the request", async () => {
    const deps = fixture(true);
    deps.authenticate.mockResolvedValueOnce("");
    const handlers = createBillingV2CheckoutHandlers(deps);
    expect((await handlers.checkout(checkout({ plan: "basic" }))).status).toBe(401);
    for (const body of [
      { plan: "free" },
      { plan: "upgrade" },
      { plan: "full", amountKopecks: 1 },
      { plan: "full", userId: randomUUID() },
      { plan: "full", offerId: "other" },
    ]) {
      expect((await handlers.checkout(checkout(body))).status).toBe(422);
    }
    expect(deps.reserve).not.toHaveBeenCalled();
  });

  it("rejects malformed, unauthorized, ambiguous and over-limit hooks before an invoice lookup", async () => {
    const deps = fixture(true);
    const handlers = createBillingV2CheckoutHandlers(deps);
    expect(
      (await handlers.webhook(hook({ eventType: "payment.success", contractId: "x" }, "wrong")))
        .status,
    ).toBe(401);
    expect((await handlers.webhook(hook({ eventType: "payment.success" }))).status).toBe(400);
    expect(
      (
        await handlers.webhook(
          hook({
            eventType: "payment.success",
            event_type: "invoice.paid",
            contractId: "x",
          }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await handlers.webhook(
          hook({
            eventType: "payment.success",
            contractId: "x",
            invoiceId: "y",
          }),
        )
      ).status,
    ).toBe(400);
    expect((await handlers.webhook(hook({ pad: "x".repeat(16500) }))).status).toBe(413);
    expect(deps.provider.fetchInvoice).not.toHaveBeenCalled();
  });

  it("never creates a provider order while the DB gate is off", async () => {
    const deps = fixture(true);
    expect(
      (await createBillingV2CheckoutHandlers(deps).checkout(checkout({ plan: "basic" }))).status,
    ).toBe(503);
    expect(deps.reserve).toHaveBeenCalledOnce();
    expect(deps.provider.createInitialMonthlyOrder).not.toHaveBeenCalled();
  });

  it("does not treat renewal, refund, cancellation or failed payment events as initial grants", async () => {
    const deps = fixture(true);
    const handlers = createBillingV2CheckoutHandlers(deps);
    for (const eventType of [
      "subscription.recurring.payment.success",
      "subscription.cancelled",
      "payment.refunded",
      "payment.failed",
    ]) {
      expect((await handlers.webhook(hook({ eventType, contractId: "x" }))).status).toBe(202);
    }
    expect(deps.provider.fetchInvoice).not.toHaveBeenCalled();
    expect(deps.apply).not.toHaveBeenCalled();
  });
});
