import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createBillingV2ReleaseCandidate,
  resolveBillingRelease,
  billingV2SandboxEnabled,
} from "@/lib/billing-v2-release.server";

const actor = randomUUID();
const now = Date.parse("2026-02-01T00:00:30Z");
const base = {
  user_id: actor,
  plan: "free",
  version: 0,
  balance: 0,
  allowance: 0,
  trial_enabled: true,
  start_ms: null,
  end_ms: null,
  trial_successful: 0,
  trial_reserved: 0,
};
const secret = "local-webhook-key-1234567890123456789";
const appUrl = "https://xreels-stage.invalid";
const checkoutOrigin = "https://test-provider.invalid";
const offers = { basic: "stage-basic", full: "stage-full" };
function request(payload?: Record<string, unknown>, key?: string) {
  return new Request(appUrl, {
    method: payload ? "POST" : "GET",
    ...(key ? { headers: { "X-Api-Key": key } } : {}),
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
}

function setup(readValue: unknown = base, config: { enabled?: boolean; sameOffer?: boolean } = {}) {
  const read = vi.fn(async () => ({ data: readValue, error: null }));
  const authenticate = vi.fn(async () => actor);
  const admit = vi.fn(async () => "queued");
  let intent: Record<string, unknown> | null = null;
  let invoice: Record<string, unknown> | null = null;
  const receipts = new Set<string>();
  const reserve = vi.fn(async (_name: string, args: Record<string, unknown>) => {
    const amount = args["p_target_plan"] === "basic" ? 169_000 : 499_000;
    intent = {
      id: args["p_intent_id"],
      provider_order_id: args["p_intent_id"],
      user_id: args["p_user_id"],
      provider: args["p_provider"],
      offer_id: args["p_offer_id"],
      target_plan: args["p_target_plan"],
      amount_kopecks: amount,
      currency: "RUB",
      checkout_created_ms: now - 60_000,
      checkout_expires_ms: now + 60_000,
      invoice_ref: null,
    };
    return { data: intent, error: null };
  });
  const createInitialMonthlyOrder = vi.fn(async (terms: Record<string, unknown>) => {
    invoice = {
      ...terms,
      status: "paid",
      chargeKind: "initial_monthly",
      invoiceRef: "provider-invoice",
      paymentId: "provider-charge",
      recurringContractId: "test-contract",
      paidAtMs: now,
      periodStartMs: now,
      periodEndMs: Date.parse("2026-03-03T00:00:30Z"),
    };
    return { ...terms, invoiceRef: "provider-invoice", paymentUrl: checkoutOrigin + "/pay-test" };
  });
  const fetchInvoice = vi.fn(async () => invoice);
  const apply = vi.fn(async (_name: string, args: Record<string, unknown>) => {
    const payment = String(args["p_payment_id"]);
    if (receipts.has(payment)) return { data: "duplicate", error: null };
    receipts.add(payment);
    return { data: "applied", error: null };
  });
  const candidate = createBillingV2ReleaseCandidate({
    enabled: config.enabled ?? true,
    read,
    admit,
    checkout: {
      webhookKey: secret,
      authenticate,
      reserve,
      findIntent: async () => intent,
      bind: async (_name, args) => {
        if (intent) intent["invoice_ref"] = args.p_invoice_ref;
        return { data: "bound", error: null };
      },
      apply,
      now: () => now,
      provider: {
        name: "sandbox-gateway",
        mode: "sandbox",
        checkoutOrigin,
        offers: config.sameOffer ? { ...offers, full: offers.basic } : offers,
        createInitialMonthlyOrder,
        fetchInvoice,
      },
    },
  });
  return {
    candidate,
    read,
    admit,
    reserve,
    createInitialMonthlyOrder,
    fetchInvoice,
    apply,
    authenticate,
  };
}

describe("release candidate: cohort and product boundary", () => {
  it("only enables sandbox, off mode does not read privileged data or touch a provider", async () => {
    for (const value of [undefined, "live", "production", "true", true])
      expect(billingV2SandboxEnabled(value)).toBe(false);
    expect(billingV2SandboxEnabled("sandbox")).toBe(true);
    const t = setup(base, { enabled: false });
    expect(await resolveBillingRelease(false, { userId: actor }, t.read)).toEqual({
      kind: "legacy",
    });
    expect((await t.candidate.describe(request())).status).toBe(503);
    expect((await t.candidate.checkout(request({ plan: "basic" }))).status).toBe(503);
    expect(t.read).not.toHaveBeenCalled();
    expect(t.createInitialMonthlyOrder).not.toHaveBeenCalled();
  });

  it.each(["legacy", "unknown", "unavailable", null, { ...base, user_id: randomUUID() }])(
    "does not fall back to another offer or start a new contract: %j",
    async (row) => {
      const t = setup(row);
      expect((await t.candidate.checkout(request({ plan: "full" }))).status).toBe(
        row === "legacy" ? 409 : 503,
      );
      expect(t.reserve).not.toHaveBeenCalled();
      expect(t.createInitialMonthlyOrder).not.toHaveBeenCalled();
    },
  );

  it("shows free trial and no balance, and blocks exhausted or overreserved trial submits", async () => {
    const t = setup({ ...base, trial_successful: 3, trial_reserved: 1 });
    const describe = await t.candidate.describe(request());
    expect(await describe.json()).toMatchObject({
      kind: "v2",
      plan: "free",
      credits: null,
      remainingTrial: 1,
      checkoutAvailable: true,
      upgradeAvailable: false,
      offers: { free: { monthlyCredits: 0 } },
    });
    const assets = [
      { uploadId: randomUUID(), hook: "Мой ролик" },
      { uploadId: randomUUID(), hook: "Ещё" },
    ];
    expect(
      (await t.candidate.admitBackings(request({ batchId: randomUUID(), lang: "ru", assets })))
        .status,
    ).toBe(409);
    expect(t.admit).not.toHaveBeenCalled();
    expect(
      (
        await t.candidate.admitBackings(
          request({ batchId: randomUUID(), lang: "ru", assets: assets.slice(0, 1) }),
        )
      ).status,
    ).toBe(200);
    expect(t.admit).toHaveBeenCalledWith(expect.objectContaining({ userId: actor }));
  });

  it.each([
    ["basic", 169_000, 0],
    ["full", 499_000, 2500],
  ] as const)(
    "requests only the configured sandbox %s offer and verifies any grant against the mapped invoice",
    async (plan, amountKopecks, monthlyCredits) => {
      const t = setup();
      expect(await (await t.candidate.describe(request())).json()).toMatchObject({
        offers: { [plan]: { monthlyKopecks: amountKopecks, monthlyCredits } },
      });
      const order = await t.candidate.checkout(request({ plan }));
      expect(order.status).toBe(200);
      expect(await order.json()).toHaveProperty("paymentUrl", checkoutOrigin + "/pay-test");
      expect(t.authenticate).toHaveBeenCalledTimes(2); // describe and checkout, once each
      expect(t.createInitialMonthlyOrder).toHaveBeenCalledWith(
        expect.objectContaining({ amountKopecks, offerId: offers[plan], currency: "RUB" }),
      );
      const event = { eventType: "payment.success", invoiceId: "provider-invoice" };
      expect((await t.candidate.webhook(request(event))).status).toBe(401);
      expect(t.fetchInvoice).not.toHaveBeenCalled();
      expect(await (await t.candidate.webhook(request(event, secret))).json()).toEqual({
        result: "applied",
      });
      expect(await (await t.candidate.webhook(request(event, secret))).json()).toEqual({
        result: "duplicate",
      });
      expect(t.apply).toHaveBeenCalledWith(
        "record_billing_v2_verified_start_invoice",
        expect.objectContaining({
          p_offer_id: offers[plan],
          p_user_id: actor,
          p_invoice_ref: "provider-invoice",
          p_period_start_ms: now,
          p_period_end_ms: Date.parse("2026-03-03T00:00:30Z"),
        }),
      );
    },
  );

  it("does not display active checkout for non-distinct provider offers", async () => {
    const t = setup(base, { sameOffer: true });
    expect(await (await t.candidate.describe(request())).json()).toHaveProperty(
      "checkoutAvailable",
      false,
    );
    expect((await t.candidate.checkout(request({ plan: "basic" }))).status).toBe(503);
    expect(t.reserve).not.toHaveBeenCalled();
  });

  it.each(["basic", "full"] as const)(
    "active %s keeps its rights without opening a second contract",
    async (plan) => {
      const t = setup({
        ...base,
        plan,
        version: 1,
        start_ms: now - 1000,
        end_ms: now + 1000,
        allowance: plan === "basic" ? 0 : 2500,
        balance: plan === "basic" ? 0 : 2497,
      });
      const rights = await (await t.candidate.describe(request())).json();
      expect(rights).toMatchObject({
        plan,
        unlimitedBackings: true,
        upgradeAvailable: false,
        checkoutAvailable: false,
      });
      expect(rights.credits).toEqual(
        plan === "basic"
          ? null
          : {
              allowance: 2500,
              balance: 2497,
              periodEnd: new Date(now + 1000).toISOString(),
            },
      );
      expect((await t.candidate.checkout(request({ plan: "full" }))).status).toBe(409);
      expect(t.createInitialMonthlyOrder).not.toHaveBeenCalled();
    },
  );
});
