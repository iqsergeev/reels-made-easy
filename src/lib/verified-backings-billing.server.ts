import { z } from "zod";
import { isLavaCheckoutHost } from "./verified-backings-redirect";
import type { LavaOfferInfo } from "./lava-offer-info.server";

const UUID = z.string().uuid();
const EMAIL = z.string().trim().email().max(255).transform((value) => value.toLowerCase());
const ISO = z.string().datetime({ offset: true });
const MERCHANT_API = "https://gate.lava.top";
const APP_ORIGIN = "https://xreels.one";
const RUB = 1690;

export type BackingsOffer = {
  productId: string; offerId: string; productName: string; offerName: string; paymentHost: string;
};
export type BoundCheckout = Omit<BackingsOffer, "paymentHost"> & {
  id: string; userId: string; email: string; rootContractId: string;
};
export type ApplyEvent = {
  checkoutId: string; contractId: string; kind: "first" | "renewal" | "cancel" | "revoke";
  eventAt: string; expiresAt: string;
};

/** Switches are independent: disabling creation must leave reconciliations of already-issued contracts on. */
export function backingsBillingOptions(env: Record<string, string | undefined> = process.env) {
  const productId = UUID.safeParse(env["LAVA_BACKINGS_PRODUCT_ID"]?.toLowerCase());
  const offerId = UUID.safeParse(env["LAVA_BACKINGS_OFFER_ID"]?.toLowerCase());
  const host = env["LAVA_BACKINGS_PAYMENT_HOST"]?.trim().toLowerCase() ?? "";
  const legacy = (env["LAVA_VERIFIED_LEGACY_PRODUCT_IDS"] ?? "").split(",")
    .map((s) => UUID.safeParse(s.trim().toLowerCase()));
  const sharedProduct = productId.success && legacy.some((id) => id.success && id.data === productId.data);
  const sharedReady = env["LAVA_VERIFIED_SHARED_LEGACY_ROOTS_READY"] === "1";
  const resourcesReady = productId.success && offerId.success &&
    productId.data !== offerId.data && legacy.length > 0 &&
    legacy.every((id) => id.success) && (!sharedProduct || sharedReady) &&
    (!sharedReady || sharedProduct);
  const requested = env["LAVA_VERIFIED_BACKINGS_RECONCILE"] === "1";
  const routesReady = requested && resourcesReady;
  // Operational approval covers the exact product/offer pair after permitted
  // first-payment/renewal evidence and storefront bypass exclusion. Changing
  // either ID invalidates issuance without disabling existing reconciliation.
  const termsReviewed = productId.success && offerId.success &&
    env["LAVA_VERIFIED_BACKINGS_REVIEWED_PAIR"] === productId.data + ":" + offerId.data;
  const hostValid = isLavaCheckoutHost(host);
  return {
    requested, enabled: routesReady, sharedProduct,
    legacyProductIds: legacy.flatMap((id) => id.success ? [id.data] : []),
    productId: productId.success ? productId.data : null,
    offerId: offerId.success ? offerId.data : null,
    canIssue: routesReady && termsReviewed && hostValid && env["YAPING_ENABLED"] === "1" && env["LAVA_VERIFIED_BACKINGS_ISSUE"] === "1",
    host,
  };
}

export function exactBackingsOffer(
  items: LavaOfferInfo[], configured: ReturnType<typeof backingsBillingOptions>,
): BackingsOffer | null {
  if (!configured.canIssue) return null;
  const exact = items.filter((item) => item.productId === configured.productId && item.offerId === configured.offerId);
  const item = exact[0];
  if (exact.length !== 1 || !item || item.productType !== "SUBSCRIPTION" || !item.productTitle?.trim() || !item.offerName?.trim()) return null;
  const prices = item.prices.filter((p) => p.currency === "RUB" && p.periodicity === "MONTHLY");
  if (prices.length !== 1 || prices[0]?.amount !== RUB) return null;
  return {
    productId: item.productId, offerId: item.offerId, productName: item.productTitle.trim(),
    offerName: item.offerName.trim(), paymentHost: configured.host,
  };
}

export type BackingsCheckoutAvailability = { available: boolean };
export const backingsCheckoutClosed = (): BackingsCheckoutAvailability => ({ available: false });

/** Read-only hint. POST checkout always rechecks state and performs the atomic reservation. */
export async function readBackingsCheckoutAvailability(
  userId: string,
  authUser: { id: string; email?: string; email_confirmed_at?: string } | null,
  env: Record<string, string | undefined>,
  deps: {
    isEligible: (userId: string) => Promise<boolean>;
    loadOffers: (apiKey: string, offerId: string) => Promise<LavaOfferInfo[]>;
  },
): Promise<BackingsCheckoutAvailability> {
  const opts = backingsBillingOptions(env);
  const apiKey = env["LAVA_API_KEY"];
  if (!opts.canIssue || !opts.offerId || !apiKey || !env["LAVA_WEBHOOK_KEY"] ||
      !UUID.safeParse(userId).success || authUser?.id !== userId ||
      !EMAIL.safeParse(authUser.email).success || !authUser.email_confirmed_at) return backingsCheckoutClosed();
  try {
    if (!(await deps.isEligible(userId))) return backingsCheckoutClosed();
    return { available: Boolean(exactBackingsOffer(await deps.loadOffers(apiKey, opts.offerId), opts)) };
  } catch {
    return backingsCheckoutClosed();
  }
}

const createReply = z.object({
  id: UUID, status: z.enum(["new", "in-progress"]),
  amountTotal: z.object({ currency: z.literal("RUB"), amount: z.literal(RUB) }),
  paymentUrl: z.string().url().max(2048),
});
function safePaymentUrl(raw: string, host: string): string | null {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && url.hostname === host && !url.port && !url.username && !url.password
      ? url.href : null;
  } catch {
    return null;
  }
}

export async function requestBackingsCheckout(offer: BackingsOffer, email: string, apiKey: string, fetcher: typeof fetch = fetch) {
  // Exactly one call. The documented API does not advertise a client idempotency key for this method.
  // Do not try another invoice, change amount, use custom ONE_TIME pricing or send an unbound public link.
  try {
    const response = await fetcher(MERCHANT_API + "/api/v3/invoice", {
      method: "POST", headers: { "X-Api-Key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      redirect: "error", signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({
        email, offerId: offer.offerId, currency: "RUB", periodicity: "MONTHLY",
        paymentProvider: "SMART_GLOCAL",
        successful_return_url: APP_ORIGIN + "/cabinet?payment=success",
        failure_return_url: APP_ORIGIN + "/cabinet?payment=failed",
        cancel_return_url: APP_ORIGIN + "/cabinet",
      }),
    });
    if (!response.ok) return null;
    const parsed = createReply.safeParse(await response.json());
    if (!parsed.success) return null;
    const paymentUrl = safePaymentUrl(parsed.data.paymentUrl, offer.paymentHost);
    return paymentUrl ? { contractId: parsed.data.id.toLowerCase(), paymentUrl } : null;
  } catch {
    return null;
  }
}

type CheckoutDeps = {
  getOffer: () => Promise<BackingsOffer | null>;
  reserve: (input: { id: string; userId: string; email: string; offer: BackingsOffer }) => Promise<string | null>;
  previous: (userId: string, email: string, offerId: string) => Promise<string | null>;
  createContract: (offer: BackingsOffer, email: string) => Promise<{ contractId: string; paymentUrl: string } | null>;
  bind: (id: string, userId: string, contract: { contractId: string; paymentUrl: string }) => Promise<boolean>;
};
export async function openVerifiedBackingsCheckout(
  account: { id: string; email: string; emailConfirmed: boolean }, deps: CheckoutDeps,
): Promise<{ ok: true; paymentUrl: string } | { ok: false; error: "closed" | "pending" | "already_subscribed" }> {
  const email = EMAIL.safeParse(account.email);
  if (!UUID.safeParse(account.id).success || !email.success || !account.emailConfirmed) return { ok: false, error: "closed" };
  try {
    const offer = await deps.getOffer();
    if (!offer) return { ok: false, error: "closed" };
    const id = crypto.randomUUID();
    const reserved = await deps.reserve({ id, userId: account.id, email: email.data, offer });
    if (reserved === "already_subscribed") return { ok: false, error: "already_subscribed" };
    if (reserved === "pending") {
      const stored = await deps.previous(account.id, email.data, offer.offerId);
      const paymentUrl = stored ? safePaymentUrl(stored, offer.paymentHost) : null;
      return paymentUrl ? { ok: true, paymentUrl } : { ok: false, error: "pending" };
    }
    if (reserved !== "reserved") return { ok: false, error: "closed" };
    const contract = await deps.createContract(offer, email.data);
    if (!contract || !UUID.safeParse(contract.contractId).success || !safePaymentUrl(contract.paymentUrl, offer.paymentHost)) return { ok: false, error: "pending" };
    // Return nothing unless the exact UUID from the provider is durably attached to this owner.
    if (!(await deps.bind(id, account.id, contract))) return { ok: false, error: "pending" };
    return { ok: true, paymentUrl: contract.paymentUrl };
  } catch {
    return { ok: false, error: "closed" };
  }
}

const providerReceipt = z.object({
  id: UUID, type: z.enum(["INVOICE", "SUBSCRIPTION_FIRST_INVOICE", "SUBSCRIPTION_RENEWAL"]),
  datetime: ISO,
  status: z.enum(["NEW", "IN_PROGRESS", "COMPLETED", "FAILED"]),
  buyer: z.object({ email: EMAIL }),
  product: z.object({ name: z.string().trim(), offer: z.string().trim() }),
  receipt: z.object({ amount: z.number(), currency: z.string() }).nullable().optional(),
  parentInvoice: z.object({ id: UUID.nullable().optional() }).nullable().optional(),
  subscriptionStatus: z.enum(["ACTIVE", "CANCELLED", "FAILED"]).nullable().optional(),
  subscriptionDetails: z.object({ expiredAt: ISO.nullable().optional() }).nullable().optional(),
});
const contractEvent = z.object({
  eventType: z.enum(["payment.success","subscription.recurring.payment.success","subscription.cancelled"]),
  product: z.object({ id: UUID }),
  contractId: UUID,
  parentContractId: UUID.nullable().optional(),
  buyer: z.object({ email: EMAIL }),
  status: z.string().optional(),
  timestamp: ISO.optional(),
  cancelledAt: ISO.optional(),
  willExpireAt: ISO.optional(),
});
const reverseEvent = z.object({
  event_type: z.enum(["refund.success", "chargeback.initiated"]),
  event_id: UUID,
  created_at: ISO,
  data: z.object({
    parent_invoice_id: UUID,
    customer_email: EMAIL,
    product: z.object({ product_id: UUID, tier_id: UUID }),
    refund_type: z.enum(["full", "partial"]).optional(),
    subscription_cancelled: z.boolean(),
  }),
});

type ReconcileDeps = {
  options: ReturnType<typeof backingsBillingOptions>;
  byContract: (contractId: string) => Promise<BoundCheckout | null>;
  legacyByRoot?: (contractId: string) => Promise<{ productId: string; offerId: string; email: string } | null>;
  lookupInvoice: (contractId: string) => Promise<unknown>;
  apply: (event: ApplyEvent) => Promise<string | null>;
};
const relevant = new Set(["payment.success","subscription.recurring.payment.success","subscription.cancelled","refund.success","chargeback.initiated"]);
const response = (code: number) => new Response(code === 200 ? "OK" : "Verified checkout needs review", { status: code });
const successStates = new Set(["applied","duplicate_or_older"]);

/** Called only after the original webhook has verified the secret and read a bounded JSON body. */
export async function reconcileVerifiedBackingsWebhook(raw: unknown, eventType: string, deps: ReconcileDeps): Promise<Response | null> {
  if (!relevant.has(eventType)) return null;
  const refund = eventType === "refund.success" || eventType === "chargeback.initiated";
  // Classify from authenticated provider product identity first. The stricter new
  // contract schema must not become a validation change for allowlisted legacy
  // renewal, cancellation or add-on events; their old handler validates them.
  const identity = refund
    ? z.object({ data: z.object({ product: z.object({ product_id: UUID }) }) }).safeParse(raw)
    : z.object({ product: z.object({ id: UUID }) }).safeParse(raw);
  const productId = identity.success
    ? ("data" in identity.data ? identity.data.data.product.product_id : identity.data.product.id).toLowerCase()
    : null;
  if (!deps.options.requested) {
    // A configured new product must never reach the generic legacy grant while paused.
    return productId !== null && productId === deps.options.productId ? response(503) : null;
  }
  if (!deps.options.enabled) return response(503);
  // Never infer identity from price, title, email or the fact that a charge succeeded.
  if (productId === null) return response(422);
  if (productId !== deps.options.productId) return deps.options.legacyProductIds.includes(productId) ? null : response(422);
  const envelope = refund ? reverseEvent.safeParse(raw) : contractEvent.safeParse(raw);
  if (!envelope.success) return response(422);
  const e = envelope.data;

  const child = ("data" in e ? e.data.parent_invoice_id : e.contractId).toLowerCase();
  const merchantInvoice = providerReceipt.safeParse(await deps.lookupInvoice(child));
  if (!merchantInvoice.success) return response(502);
  const invoice = merchantInvoice.data;
  if (invoice.id.toLowerCase() !== child || invoice.type === "INVOICE") return response(422);
  const parent = invoice.parentInvoice?.id?.toLowerCase() ?? null;
  if ((invoice.type === "SUBSCRIPTION_RENEWAL" && (!parent || parent === child)) ||
      (invoice.type === "SUBSCRIPTION_FIRST_INVOICE" && parent !== null)) return response(422);
  const root = parent ?? child;
  const checkout = await deps.byContract(root);
  if (!checkout) {
    // A shared product ID does not prove the old plan. Only an independently
    // verified provider root may reach the existing legacy handler.
    if (!deps.options.sharedProduct || !deps.legacyByRoot) return response(409);
    const legacy = await deps.legacyByRoot(root);
    if (!legacy) return response(409);
    if (legacy.productId !== productId || legacy.offerId === deps.options.offerId ||
        legacy.email !== invoice.buyer.email) return response(422);
    if ("data" in e) {
      if (e.data.product.tier_id.toLowerCase() !== legacy.offerId ||
          e.data.customer_email !== legacy.email) return response(422);
    } else {
      const eventParent = e.parentContractId?.toLowerCase() ?? null;
      if (e.buyer.email !== legacy.email || eventParent !== parent ||
          (e.eventType === "payment.success" && parent !== null) ||
          (e.eventType === "subscription.recurring.payment.success" && parent === null)) return response(422);
    }
    return null;
  }
  if (checkout.rootContractId !== root || checkout.offerId !== deps.options.offerId || checkout.productId !== productId ||
    checkout.productName !== invoice.product.name || checkout.offerName !== invoice.product.offer ||
    checkout.email !== invoice.buyer.email) return response(422);

  let kind: ApplyEvent["kind"];
  let eventAt: string;
  let expiresAt: string;
  if ("data" in e) {
    if (e.data.product.tier_id.toLowerCase() !== checkout.offerId || e.data.customer_email !== checkout.email) return response(422);
    // No entitlement change from a partial refund which explicitly leaves the plan active.
    if (e.event_type === "refund.success" && e.data.refund_type === "partial" && !e.data.subscription_cancelled) return response(200);
    if (e.event_type === "refund.success" && !e.data.refund_type && !e.data.subscription_cancelled) return response(422);
    kind = "revoke"; eventAt = e.created_at; expiresAt = e.created_at;
  } else if (e.eventType === "subscription.cancelled") {
    if (e.buyer.email !== checkout.email || !e.cancelledAt || !e.willExpireAt || invoice.subscriptionStatus !== "CANCELLED") return response(422);
    kind = "cancel"; eventAt = e.cancelledAt; expiresAt = e.willExpireAt;
  } else {
    if (e.buyer.email !== checkout.email || e.status !== "subscription-active" ||
      invoice.status !== "COMPLETED" || invoice.subscriptionStatus !== "ACTIVE" ||
      invoice.receipt?.amount !== RUB || invoice.receipt.currency !== "RUB" ||
      !invoice.subscriptionDetails?.expiredAt || !e.timestamp ||
      Math.abs(Date.parse(e.timestamp) - Date.parse(invoice.datetime)) > 3600_000 ||
      Date.parse(invoice.subscriptionDetails.expiredAt) <= Date.parse(invoice.datetime) ||
      Date.parse(invoice.subscriptionDetails.expiredAt) > Date.parse(invoice.datetime) + 32 * 86_400_000) return response(422);
    kind = e.eventType === "payment.success" ? "first" : "renewal";
    if (kind === "first"
      ? invoice.type !== "SUBSCRIPTION_FIRST_INVOICE" || !!e.parentContractId
      : invoice.type !== "SUBSCRIPTION_RENEWAL" || e.parentContractId?.toLowerCase() !== root) return response(422);
    // Use provider invoice timestamps/expiry, never add a second month on retry.
    eventAt = invoice.datetime; expiresAt = invoice.subscriptionDetails.expiredAt;
  }
  const applied = await deps.apply({ checkoutId: checkout.id, contractId: child, kind, eventAt, expiresAt });
  return response(applied && successStates.has(applied) ? 200 : 409);
}
