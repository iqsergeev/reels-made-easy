import { describe, expect, it, vi } from "vitest";
import {
  backingsBillingOptions, exactBackingsOffer, openVerifiedBackingsCheckout, reconcileVerifiedBackingsWebhook,
  requestBackingsCheckout, readBackingsCheckoutAvailability,
} from "@/lib/verified-backings-billing.server";
import { handleLavaWebhook } from "@/lib/lava-webhook.server";

const id = (n: number) => "11111111-2222-4333-8444-" + String(n).padStart(12, "0");
const ids = { owner: id(1), old: id(2), addons: id(3), product: id(4), offer: id(5), root: id(6), renewal: id(7), checkout: id(8) };
const env = {
  LAVA_BACKINGS_PRODUCT_ID: ids.product, LAVA_BACKINGS_OFFER_ID: ids.offer, LAVA_BACKINGS_PAYMENT_HOST: "pay.lava.top",
  LAVA_VERIFIED_LEGACY_PRODUCT_IDS: ids.old + "," + ids.addons, LAVA_VERIFIED_BACKINGS_RECONCILE: "1",
  LAVA_VERIFIED_BACKINGS_ISSUE: "1", YAPING_ENABLED: "1",
  LAVA_VERIFIED_BACKINGS_REVIEWED_PAIR: ids.product + ":" + ids.offer,
};
const options = backingsBillingOptions(env);
const listing = {
  productId: ids.product, productTitle: "Подложки", offerId: ids.offer, offerName: "Ежемесячно",
  productType: "SUBSCRIPTION", recurrent: "monthly", prices: [{ amount: 1690, currency: "RUB", periodicity: "MONTHLY" }],
};
const offer = exactBackingsOffer([listing], options)!;
const account = { id: ids.owner, email: "Owner@Example.com", emailConfirmed: true };
const createdAt = "2026-12-17T17:00:00Z";
const expiresAt = "2027-01-16T17:00:00Z";
const paymentUrl = "https://pay.lava.top/mock-checkout";
const invoice = {
  id: ids.root, type: "SUBSCRIPTION_FIRST_INVOICE", datetime: createdAt, status: "COMPLETED",
  buyer: { email: account.email }, product: { name: listing.productTitle, offer: listing.offerName },
  receipt: { amount: 1690, currency: "RUB" }, subscriptionStatus: "ACTIVE",
  subscriptionDetails: { expiredAt: expiresAt },
};
const success = {
  eventType: "payment.success", product: { id: ids.product }, contractId: ids.root,
  buyer: { email: account.email }, status: "subscription-active", timestamp: createdAt,
};
const setupReconcile = () => ({
  options,
  byContract: vi.fn<Parameters<typeof reconcileVerifiedBackingsWebhook>[2]["byContract"]>(async () => ({
    productId: ids.product, offerId: ids.offer, id: ids.checkout, userId: ids.owner,
    email: "owner@example.com", rootContractId: ids.root, productName: listing.productTitle, offerName: listing.offerName,
  })),
  lookupInvoice: vi.fn<Parameters<typeof reconcileVerifiedBackingsWebhook>[2]["lookupInvoice"]>(async () => invoice),
  apply: vi.fn<Parameters<typeof reconcileVerifiedBackingsWebhook>[2]["apply"]>(async () => "applied"),
});
function setupCheckout() {
  return {
    getOffer: vi.fn(async () => offer),
    reserve: vi.fn<Parameters<typeof openVerifiedBackingsCheckout>[1]["reserve"]>(async () => "reserved"),
    createContract: vi.fn<Parameters<typeof openVerifiedBackingsCheckout>[1]["createContract"]>(async () => ({ contractId: ids.root, paymentUrl })),
    bind: vi.fn<Parameters<typeof openVerifiedBackingsCheckout>[1]["bind"]>(async () => true),
    previous: vi.fn<Parameters<typeof openVerifiedBackingsCheckout>[1]["previous"]>(async () => paymentUrl),
  };
}

describe("closed-by-default checkout configuration", () => {
  it("leaves legacy alone without configuration and requires exact routing and feature flags to issue", () => {
    expect(backingsBillingOptions({})).toMatchObject({ requested: false, enabled: false, canIssue: false });
    expect(backingsBillingOptions({ ...env, LAVA_BACKINGS_PAYMENT_HOST: "lava.top.example.test" }))
      .toMatchObject({ enabled: true, canIssue: false });
    expect(backingsBillingOptions({ ...env, LAVA_VERIFIED_BACKINGS_ISSUE: "0" })).toMatchObject({ enabled: true, canIssue: false });
    expect(backingsBillingOptions({ ...env, YAPING_ENABLED: "0" })).toMatchObject({ enabled: true, canIssue: false });
    expect(backingsBillingOptions({ ...env, LAVA_VERIFIED_LEGACY_PRODUCT_IDS: ids.product })).toMatchObject({ requested: true, enabled: false, canIssue: false });
  });
  it("requires the verified product and exactly 1690 RUB monthly; names or a matching numerical price elsewhere are insufficient", () => {
    expect(offer).toMatchObject({ offerId: ids.offer, productId: ids.product, paymentHost: "pay.lava.top" });
    for (const mismatch of [
      { ...listing, productType: "DIGITAL_PRODUCT" }, { ...listing, offerId: ids.old },
      { ...listing, prices: [{ amount: 1590, currency: "RUB", periodicity: "MONTHLY" }] },
      { ...listing, prices: [{ amount: 1690, currency: "RUB", periodicity: "ONE_TIME" }] },
      { ...listing, prices: [{ amount: 1690, currency: "USD", periodicity: "MONTHLY" }] },
    ]) expect(exactBackingsOffer([mismatch], options)).toBeNull();
    expect(exactBackingsOffer([listing, listing], options)).toBeNull();
  });
  it("creates strictly one API invoice without custom price or fallback and checks returned amount and host", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({
      id: ids.root, status: "new", amountTotal: { amount: 1690, currency: "RUB" }, paymentUrl,
    }, { status: 201 }));
    expect(await requestBackingsCheckout(offer, "owner@example.com", "test", fetcher)).toEqual({ contractId: ids.root, paymentUrl });
    const [endpoint, req] = fetcher.mock.calls[0]!;
    expect(endpoint).toBe("https://gate.lava.top/api/v3/invoice");
    expect(JSON.parse(req?.body as string)).toMatchObject({ currency: "RUB", periodicity: "MONTHLY", offerId: ids.offer });
    expect(JSON.parse(req?.body as string)).not.toHaveProperty("amount");
    fetcher.mockClear();
    fetcher.mockResolvedValueOnce(new Response("5xx", { status: 502 }));
    expect(await requestBackingsCheckout(offer, "owner@example.com", "test", fetcher)).toBeNull();
    expect(fetcher).toHaveBeenCalledOnce();
    fetcher.mockResolvedValueOnce(Response.json({ id: ids.root, status: "new", amountTotal: { amount: 1690, currency: "RUB" }, paymentUrl: "https://pay.lava.top.evil.test/" }));
    expect(await requestBackingsCheckout(offer, "owner@example.com", "test", fetcher)).toBeNull();
  });
  it("returns the URL only after durable owner-bound contract association", async () => {
    const deps = setupCheckout();
    expect(await openVerifiedBackingsCheckout(account, deps)).toEqual({ ok: true, paymentUrl });
    expect(deps.reserve).toHaveBeenCalledWith({ id: expect.any(String), userId: ids.owner, email: "owner@example.com", offer });
    expect(deps.bind).toHaveBeenCalledWith(expect.any(String), ids.owner, { contractId: ids.root, paymentUrl });
    deps.bind.mockResolvedValue(false);
    await expect(openVerifiedBackingsCheckout(account, deps)).resolves.toEqual({ ok: false, error: "pending" });
  });
  it("refuses existing active access and resumes the same pending link without a second purchase", async () => {
    const deps = setupCheckout();
    deps.reserve.mockResolvedValueOnce("already_subscribed").mockResolvedValueOnce("pending");
    expect(await openVerifiedBackingsCheckout(account, deps)).toEqual({ ok: false, error: "already_subscribed" });
    expect(await openVerifiedBackingsCheckout(account, deps)).toEqual({ ok: true, paymentUrl });
    expect(deps.createContract).not.toHaveBeenCalled();
    expect(deps.previous).toHaveBeenCalledExactlyOnceWith(ids.owner, "owner@example.com", ids.offer);
    expect(await openVerifiedBackingsCheckout({ ...account, emailConfirmed: false }, deps)).toEqual({ ok: false, error: "closed" });
    expect(deps.reserve).toHaveBeenCalledTimes(2);
  });
});

describe("authenticated callback reconciliation", () => {
  it("passes real legacy and add-on product ids to the old path, quarantines unknown/missing identities", async () => {
    const deps = setupReconcile();
    expect(await reconcileVerifiedBackingsWebhook({ ...success, product: { id: ids.old } }, success.eventType, deps)).toBeNull();
    expect(await reconcileVerifiedBackingsWebhook({ ...success, product: { id: ids.addons } }, success.eventType, deps)).toBeNull();
    expect((await reconcileVerifiedBackingsWebhook({ ...success, product: { id: id(50) } }, success.eventType, deps))?.status).toBe(422);
    expect((await reconcileVerifiedBackingsWebhook({ ...success, product: undefined }, success.eventType, deps))?.status).toBe(422);
    expect(deps.lookupInvoice).not.toHaveBeenCalled();
    expect(deps.apply).not.toHaveBeenCalled();
  });
  it("fails closed for the known new product if reconciliation is switched off or misconfigured", async () => {
    const deps = setupReconcile();
    for (const changed of [{ LAVA_VERIFIED_BACKINGS_RECONCILE: "0" }, { LAVA_VERIFIED_LEGACY_PRODUCT_IDS: ids.product }]) {
      const paused = { ...deps, options: backingsBillingOptions({ ...env, ...changed }) };
      expect((await reconcileVerifiedBackingsWebhook(success, success.eventType, paused))?.status).toBe(503);
    }
    const paused = { ...deps, options: backingsBillingOptions({ ...env, LAVA_VERIFIED_BACKINGS_RECONCILE: "0" }) };
    expect(await reconcileVerifiedBackingsWebhook({ ...success, product: { id: ids.old } }, success.eventType, paused)).toBeNull();
    expect(deps.lookupInvoice).not.toHaveBeenCalled();
  });
  it("never falls through for a candidate whose checkout was not created by our site", async () => {
    const deps = setupReconcile();
    deps.byContract.mockResolvedValue(null);
    expect((await reconcileVerifiedBackingsWebhook(success, success.eventType, deps))?.status).toBe(409);
    expect(deps.apply).not.toHaveBeenCalled();
  });
  it("settles a first paid invoice for the exact seeded checkout and provider expiry", async () => {
    const deps = setupReconcile();
    expect((await reconcileVerifiedBackingsWebhook(success, success.eventType, deps))?.status).toBe(200);
    expect(deps.byContract).toHaveBeenCalledWith(ids.root);
    expect(deps.apply).toHaveBeenCalledExactlyOnceWith({
      checkoutId: ids.checkout, contractId: ids.root, kind: "first", eventAt: createdAt, expiresAt,
    });
  });
  it("confirms real parent invoice identity on renewal; repeated callback uses the same contract and expiry", async () => {
    const deps = setupReconcile();
    const renewal = { ...success, eventType: "subscription.recurring.payment.success", contractId: ids.renewal, parentContractId: ids.root };
    deps.lookupInvoice.mockResolvedValue({ ...invoice, id: ids.renewal, type: "SUBSCRIPTION_RENEWAL", parentInvoice: { id: ids.root } });
    deps.apply.mockResolvedValueOnce("applied").mockResolvedValueOnce("duplicate_or_older");
    for (let i = 0; i < 2; i++)
      expect((await reconcileVerifiedBackingsWebhook(renewal, renewal.eventType, deps))?.status).toBe(200);
    expect(deps.apply.mock.calls).toEqual([[{ checkoutId: ids.checkout, contractId: ids.renewal, kind: "renewal", eventAt: createdAt, expiresAt }],
      [{ checkoutId: ids.checkout, contractId: ids.renewal, kind: "renewal", eventAt: createdAt, expiresAt }]]);
    expect((await reconcileVerifiedBackingsWebhook({ ...renewal, parentContractId: id(50) }, renewal.eventType, deps))?.status).toBe(422);
    expect(deps.apply).toHaveBeenCalledTimes(2);
  });
  it("accepts only paid recurring RUB receipts, correct buyer, exact identity and sane expiry", async () => {
    const deps = setupReconcile();
    for (const bad of [
      { id: id(50) }, { status: "IN_PROGRESS" }, { subscriptionStatus: "CANCELLED" },
      { type: "INVOICE" }, { buyer: { email: "other@example.com" } },
      { receipt: { currency: "EUR", amount: 1690 } }, { receipt: { currency: "RUB", amount: 1590 } },
      { product: { name: listing.productTitle, offer: "Your custom value" } },
      { subscriptionDetails: { expiredAt: "2027-12-17T17:00:00Z" } },
    ]) {
      deps.lookupInvoice.mockResolvedValue({ ...invoice, ...bad });
      expect((await reconcileVerifiedBackingsWebhook(success, success.eventType, deps))?.status).toBe(422);
    }
    expect(deps.apply).not.toHaveBeenCalled();
  });
  it("keeps the legacy provider renewal contract and amount through the existing handler", async () => {
    const deps = setupReconcile();
    const legacy = { ...success, eventType: "subscription.recurring.payment.success", contractId: ids.renewal,
      parentContractId: ids.root, product: { id: ids.old }, amount: 1590, currency: "RUB" };
    const checkLegacyInvoice = vi.fn(async () => Response.json(invoice));
    const applyLegacy = vi.fn(async () => "applied");
    const response = await handleLavaWebhook(new Request("https://xreels.one/api/public/lava-webhook", {
      method: "POST", headers: { "X-Api-Key": "synthetic" }, body: JSON.stringify(legacy),
    }), { webhookKey: "synthetic", apiKey: "fake", fetchInvoice: checkLegacyInvoice, apply: applyLegacy,
      reconcileVerified: (raw, type) => reconcileVerifiedBackingsWebhook(raw, type, deps) });
    expect(response.status).toBe(200);
    expect(checkLegacyInvoice).toHaveBeenCalledTimes(1);
    expect(applyLegacy).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ p_contract_id: ids.renewal }));
    expect(deps.lookupInvoice).not.toHaveBeenCalled();
    expect(deps.apply).not.toHaveBeenCalled();
  });

  it("does not require verified-contract fields on an allowlisted legacy-only event", async () => {
    const deps = setupReconcile();
    const raw = { event_type: "refund.success", data: { product: { product_id: ids.old } } };
    expect(await reconcileVerifiedBackingsWebhook(raw, raw.event_type, deps)).toBeNull();
    const unknown = { ...raw, data: { product: { product_id: id(50) } } };
    expect((await reconcileVerifiedBackingsWebhook(unknown, raw.event_type, deps))?.status).toBe(422);
    const basic = { ...raw, data: { product: { product_id: ids.product } } };
    expect((await reconcileVerifiedBackingsWebhook(basic, raw.event_type, deps))?.status).toBe(422);
    expect(deps.lookupInvoice).not.toHaveBeenCalled();
  });

  it("does not invoke the legacy updater for a bound payment; webhooks with a bad secret perform no reads", async () => {
    const apply = vi.fn(async () => "applied");
    const deps = setupReconcile();
    const hook = vi.fn((raw, eventType: string) => reconcileVerifiedBackingsWebhook(raw, eventType, deps));
    const send = (key: string, body = success) => handleLavaWebhook(new Request("https://xreels.one/api/public/lava-webhook", {
      method: "POST", headers: { "X-Api-Key": key }, body: JSON.stringify(body),
    }), { webhookKey: "synthetic", apiKey: "fake", fetchInvoice: vi.fn(), apply, reconcileVerified: hook });
    expect((await send("invalid")).status).toBe(401);
    expect(hook).not.toHaveBeenCalled();
    expect((await send("synthetic")).status).toBe(200);
    expect(hook).toHaveBeenCalledOnce();
    expect(apply).not.toHaveBeenCalled();
  });
  it("reconciles cancellation using the known chain and ignores partial refunds that retain access", async () => {
    const deps = setupReconcile();
    deps.lookupInvoice.mockResolvedValue({ ...invoice, subscriptionStatus: "CANCELLED" });
    const cancel = { ...success, eventType: "subscription.cancelled", cancelledAt: createdAt, willExpireAt: expiresAt };
    expect((await reconcileVerifiedBackingsWebhook(cancel, cancel.eventType, deps))?.status).toBe(200);
    expect(deps.apply).toHaveBeenCalledExactlyOnceWith({ checkoutId: ids.checkout, contractId: ids.root, kind: "cancel", eventAt: createdAt, expiresAt });
    const refund = { event_type: "refund.success", event_id: id(12), created_at: createdAt, data: {
      product: { product_id: ids.product, tier_id: ids.offer }, parent_invoice_id: ids.root,
      customer_email: account.email, subscription_cancelled: false, refund_type: "partial",
    } };
    expect((await reconcileVerifiedBackingsWebhook(refund, refund.event_type, deps))?.status).toBe(200);
    expect(deps.apply).toHaveBeenCalledOnce();
    refund.data.refund_type = "full";
    expect((await reconcileVerifiedBackingsWebhook(refund, refund.event_type, deps))?.status).toBe(200);
    expect(deps.apply).toHaveBeenLastCalledWith({ checkoutId: ids.checkout, contractId: ids.root, kind: "revoke", eventAt: createdAt, expiresAt: createdAt });
  });
});

describe("subscription levels sharing a Lava product", () => {
  const sharedEnv = {
    ...env, LAVA_VERIFIED_LEGACY_PRODUCT_IDS: ids.product + "," + ids.addons,
    LAVA_VERIFIED_SHARED_LEGACY_ROOTS_READY: "1",
  };
  const renewal = { ...success, eventType: "subscription.recurring.payment.success", contractId: ids.renewal, parentContractId: ids.root };
  function setupShared() {
    const deps = {
      ...setupReconcile(), options: backingsBillingOptions(sharedEnv),
      legacyByRoot: vi.fn(async (_: string) => ({ productId: ids.product, offerId: ids.old, email: "owner@example.com" })),
    };
    deps.lookupInvoice.mockResolvedValue({ ...invoice, id: ids.renewal, type: "SUBSCRIPTION_RENEWAL", parentInvoice: { id: ids.root } });
    return deps;
  }
  it("is opt-in; enabling the legacy database proof gate cannot alone issue sales", async () => {
    expect(backingsBillingOptions({ ...sharedEnv, LAVA_VERIFIED_SHARED_LEGACY_ROOTS_READY: undefined })).toMatchObject({ enabled: false, canIssue: false });
    expect(backingsBillingOptions({ ...sharedEnv, LAVA_VERIFIED_BACKINGS_ISSUE: undefined })).toMatchObject({ enabled: true, canIssue: false, sharedProduct: true });
  });
  it("prioritizes a bound Basic checkout over legacy registration on the same root", async () => {
    const deps = setupShared();
    expect((await reconcileVerifiedBackingsWebhook(renewal, renewal.eventType, deps))?.status).toBe(200);
    expect(deps.byContract).toHaveBeenCalledExactlyOnceWith(ids.root);
    expect(deps.legacyByRoot).not.toHaveBeenCalled();
    expect(deps.apply).toHaveBeenCalledTimes(1);
  });
  it("only passes an independently registered legacy root with matching buyer and provider parent", async () => {
    const deps = setupShared();
    deps.byContract.mockResolvedValue(null);
    expect(await reconcileVerifiedBackingsWebhook(renewal, renewal.eventType, deps)).toBeNull();
    expect(deps.legacyByRoot).toHaveBeenCalledExactlyOnceWith(ids.root);
    expect((await reconcileVerifiedBackingsWebhook({ ...renewal, parentContractId: ids.old }, renewal.eventType, deps))?.status).toBe(422);
    expect((await reconcileVerifiedBackingsWebhook({ ...renewal, buyer: { email: "other@example.com" } }, renewal.eventType, deps))?.status).toBe(422);
    deps.legacyByRoot.mockResolvedValueOnce({ productId: ids.product, offerId: ids.offer, email: "owner@example.com" });
    expect((await reconcileVerifiedBackingsWebhook(renewal, renewal.eventType, deps))?.status).toBe(422);
    expect(deps.apply).not.toHaveBeenCalled();
  });
  it("quarantines unbound Basic or legacy-lookalike roots; a merchant lookup failure is not a legacy decision", async () => {
    const deps = setupShared();
    deps.byContract.mockResolvedValue(null);
    deps.legacyByRoot.mockImplementationOnce(async () => null as never);
    expect((await reconcileVerifiedBackingsWebhook(renewal, renewal.eventType, deps))?.status).toBe(409);
    deps.lookupInvoice.mockResolvedValue(null);
    expect((await reconcileVerifiedBackingsWebhook(renewal, renewal.eventType, deps))?.status).toBe(502);
    expect(deps.apply).not.toHaveBeenCalled();
  });
});

describe("authenticated read-only checkout availability", () => {
  const merchantEnv = { ...env, LAVA_API_KEY: "fixture-merchant", LAVA_WEBHOOK_KEY: "fixture-webhook" };
  const authUser = { ...account, email_confirmed_at: createdAt };
  function setupRead() {
    return { isEligible: vi.fn(async () => true), loadOffers: vi.fn(async () => [listing]) };
  }
  it("requires the exact approved pair and independent issue/auth/routing gates before any merchant or database read", async () => {
    const d = setupRead();
    for (const override of [
      { LAVA_VERIFIED_BACKINGS_REVIEWED_PAIR: undefined },
      { LAVA_BACKINGS_OFFER_ID: ids.old },
      { LAVA_VERIFIED_BACKINGS_ISSUE: undefined },
      { LAVA_VERIFIED_LEGACY_PRODUCT_IDS: ids.product },
      { LAVA_WEBHOOK_KEY: undefined },
    ]) expect(await readBackingsCheckoutAvailability(ids.owner, authUser, { ...merchantEnv, ...override }, d)).toEqual({ available: false });
    expect(await readBackingsCheckoutAvailability(ids.old, authUser, merchantEnv, d)).toEqual({ available: false });
    expect(await readBackingsCheckoutAvailability(ids.owner, { id: ids.owner, email: account.email }, merchantEnv, d)).toEqual({ available: false });
    expect(d.loadOffers).not.toHaveBeenCalled();
    expect(d.isEligible).not.toHaveBeenCalled();
  });
  it("only reads merchant terms for an eligible account and returns just a boolean", async () => {
    const d = setupRead();
    d.isEligible.mockResolvedValueOnce(false);
    expect(await readBackingsCheckoutAvailability(ids.owner, authUser, merchantEnv, d)).toEqual({ available: false });
    expect(d.loadOffers).not.toHaveBeenCalled();
    expect(await readBackingsCheckoutAvailability(ids.owner, authUser, merchantEnv, d)).toEqual({ available: true });
    expect(d.isEligible).toHaveBeenLastCalledWith(ids.owner);
    expect(d.loadOffers).toHaveBeenCalledExactlyOnceWith("fixture-merchant", ids.offer);
  });
  it("fails closed on a changed monthly price, missing offer, or unavailable merchant", async () => {
    const d = setupRead();
    d.loadOffers.mockResolvedValueOnce([{ ...listing, prices: [{ amount: 1590, currency: "RUB", periodicity: "MONTHLY" }] }])
      .mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("fixture outage"));
    for (let i = 0; i < 3; i++) expect(await readBackingsCheckoutAvailability(ids.owner, authUser, merchantEnv, d)).toEqual({ available: false });
  });
});
