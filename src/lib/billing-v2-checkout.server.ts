import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { V2_PLANS, type V2PaidPlan } from "./billing-v2-policy";
import { applyV2Invoice, type V2InvoiceRpc } from "./billing-v2-storage.server";
import { isConfirmedMonthlyInterval } from "./billing-v2-provider-period";

const uuid = z.string().uuid();
const id = z
  .string()
  .min(1)
  .max(200)
  .refine((value) => value === value.trim());
const providerName = z.string().regex(/^sandbox-[a-z0-9-]{1,32}$/);
const millis = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const plan = z.enum(["basic", "full"]);
const reservedIntent = z
  .object({
    id: uuid,
    user_id: uuid,
    provider: providerName,
    provider_order_id: uuid,
    offer_id: id,
    target_plan: plan,
    amount_kopecks: z.number().int(),
    currency: z.literal("RUB"),
    checkout_created_ms: millis,
    checkout_expires_ms: millis,
    invoice_ref: id.nullable(),
  })
  .refine(
    (intent) =>
      intent.id === intent.provider_order_id &&
      intent.amount_kopecks === V2_PLANS[intent.target_plan].monthlyKopecks &&
      intent.checkout_created_ms < intent.checkout_expires_ms,
  );
const reservationProblem = z.enum([
  "disabled",
  "invalid",
  "not_found",
  "legacy",
  "expired",
  "conflict",
]);
const checkoutInput = z.object({ plan }).strict();
type ReservedIntent = z.infer<typeof reservedIntent>;
type ReservationProblem = z.infer<typeof reservationProblem>;
export const RESERVE_V2_START_RPC = "reserve_billing_v2_start" as const;
export type ReserveV2StartRpc = (
  name: typeof RESERVE_V2_START_RPC,
  args: {
    p_user_id: string;
    p_intent_id: string;
    p_provider: string;
    p_offer_id: string;
    p_target_plan: V2PaidPlan;
  },
) => PromiseLike<{ data: unknown; error: unknown }>;

const orderTerms = z.object({
  providerOrderId: uuid,
  offerId: id,
  amountKopecks: z.number().int(),
  currency: z.literal("RUB"),
});
const createdOrder = orderTerms.extend({
  invoiceRef: id,
  paymentUrl: z.string().max(2048).url(),
  expiresAtMs: millis,
});
const paidInvoice = orderTerms
  .extend({
    /** ID used in the authenticated lookup response (not just echoed from its request). */
    invoiceRef: id,
    status: z.literal("paid"),
    paymentId: id,
    recurringContractId: id,
    chargeKind: z.literal("initial_monthly"),
    paidAtMs: millis,
    periodStartMs: millis,
    periodEndMs: millis,
  })
  .refine(
    (p) =>
      p.paidAtMs === p.periodStartMs && isConfirmedMonthlyInterval(p.periodStartMs, p.periodEndMs),
  );

type SandboxProvider = {
  /** No live provider adapter is shipped or reachable through this path. */
  name: string;
  mode: "sandbox";
  checkoutOrigin: string;
  offers: Readonly<Record<V2PaidPlan, string>>;
  /** Same idempotencyKey always returns the same order, including after a lost response. */
  createInitialMonthlyOrder: (
    terms: z.infer<typeof orderTerms> & {
      expiresAtMs: number;
      idempotencyKey: string;
      buyerId: string;
    },
  ) => Promise<unknown>;
  /**
   * Read authoritative details via a separate authenticated lookup. Return null for
   * an unowned/unknown/unpaid invoice. Throw for transient transport or verification failure.
   */
  fetchInvoice: (invoiceRef: string) => Promise<unknown>;
};

export type BillingV2CheckoutDeps = {
  enabled?: boolean;
  provider: SandboxProvider;
  webhookKey?: string;
  /** Server-side claims verification; never read the account id from client input. */
  authenticate: (request: Request) => Promise<string | null>;
  reserve: ReserveV2StartRpc;
  /** Service read by (provider, provider_order_id); null for no matching v2 intent. */
  findIntent: (provider: string, providerOrderId: string) => Promise<unknown>;
  bind: (
    name: "bind_billing_v2_start_invoice",
    args: {
      p_intent_id: string;
      p_user_id: string;
      p_provider: string;
      p_offer_id: string;
      p_invoice_ref: string;
    },
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  apply: (
    name: "record_billing_v2_verified_start_invoice",
    args: Parameters<V2InvoiceRpc>[1] & {
      p_invoice_ref: string;
    },
  ) => ReturnType<V2InvoiceRpc>;
  now?: () => number;
};

const envelope = z.object({
  eventType: id.optional(),
  event_type: id.optional(),
  invoiceId: id.optional(),
  contractId: id.optional(),
});
const INVOICE_EVENTS = new Set(["payment.success", "invoice.paid"]);
const BODY_LIMIT = 16384;

function response(status: number, body: Record<string, string>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function bodyJson(request: Request) {
  if (Number(request.headers.get("content-length")) > BODY_LIMIT)
    return { error: "too_large" } as const;
  const reader = request.body?.getReader();
  if (!reader) return { error: "invalid_json" } as const;
  try {
    let count = 0;
    let text = "";
    const decoder = new TextDecoder("utf-8", { fatal: true });
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > BODY_LIMIT) {
        void reader.cancel().catch(() => undefined);
        return { error: "too_large" } as const;
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return { data: JSON.parse(text) as unknown };
  } catch {
    return { error: "invalid_json" } as const;
  } finally {
    reader.releaseLock();
  }
}

export function sameSecret(supplied: string | null, expected: string) {
  if (!supplied) return false;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function httpsUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function orderMatches(terms: z.infer<typeof orderTerms>, intent: ReservedIntent) {
  return (
    terms.providerOrderId === intent.provider_order_id &&
    terms.offerId === intent.offer_id &&
    terms.amountKopecks === intent.amount_kopecks &&
    terms.currency === intent.currency
  );
}

function checkoutProblem(problem: ReservationProblem) {
  const code = {
    disabled: 503,
    invalid: 422,
    not_found: 404,
    legacy: 409,
    expired: 409,
    conflict: 409,
  }[problem];
  return response(code, { result: problem });
}

/**
 * Use these handlers as the HTTP entry point on an isolated test harness. No
 * app router, Lava merchant, checkout UI, or access middleware is wired here.
 */
export function createBillingV2CheckoutHandlers(deps: BillingV2CheckoutDeps) {
  const { provider } = deps;
  const now = deps.now ?? Date.now;
  const checkoutOrigin = httpsUrl(provider.checkoutOrigin);
  const configured =
    deps.enabled === true &&
    provider.mode === "sandbox" &&
    providerName.safeParse(provider.name).success &&
    checkoutOrigin?.origin === provider.checkoutOrigin &&
    id.safeParse(provider.offers.basic).success &&
    id.safeParse(provider.offers.full).success &&
    provider.offers.basic !== provider.offers.full &&
    typeof deps.webhookKey === "string" &&
    deps.webhookKey.length >= 32;

  return {
    available: configured === true,
    async checkout(request: Request) {
      if (!configured) return response(503, { result: "disabled" });
      if (request.method !== "POST") return response(405, { result: "method_not_allowed" });
      try {
        const owner = uuid.safeParse(await deps.authenticate(request));
        if (!owner.success) return response(401, { result: "unauthenticated" });
        const body = await bodyJson(request);
        if (body.error)
          return response(body.error === "too_large" ? 413 : 400, { result: body.error });
        const input = checkoutInput.safeParse(body.data);
        if (!input.success) return response(422, { result: "invalid_plan" });
        const target = input.data.plan;
        const offerId = provider.offers[target];
        const { data, error } = await deps.reserve(RESERVE_V2_START_RPC, {
          p_user_id: owner.data,
          p_intent_id: randomUUID(),
          p_provider: provider.name,
          p_offer_id: offerId,
          p_target_plan: target,
        });
        if (error) return response(503, { result: "storage_unavailable" });
        const problem = reservationProblem.safeParse(data);
        if (problem.success) return checkoutProblem(problem.data);
        const validation = reservedIntent.safeParse(data);
        if (!validation.success) return response(503, { result: "storage_unavailable" });
        const intent = validation.data;
        if (
          intent.user_id !== owner.data ||
          intent.provider !== provider.name ||
          intent.offer_id !== offerId ||
          intent.target_plan !== target
        )
          return response(409, { result: "conflict" });
        if (now() >= intent.checkout_expires_ms) return checkoutProblem("expired");

        const order = createdOrder.safeParse(
          await provider.createInitialMonthlyOrder({
            providerOrderId: intent.provider_order_id,
            idempotencyKey: intent.provider_order_id,
            buyerId: intent.user_id,
            offerId: intent.offer_id,
            amountKopecks: intent.amount_kopecks,
            currency: intent.currency,
            expiresAtMs: intent.checkout_expires_ms,
          }),
        );
        if (
          !order.success ||
          !orderMatches(order.data, intent) ||
          order.data.expiresAtMs !== intent.checkout_expires_ms ||
          httpsUrl(order.data.paymentUrl)?.origin !== provider.checkoutOrigin
        )
          return response(502, { result: "invalid_provider_order" });
        const binding = await deps.bind("bind_billing_v2_start_invoice", {
          p_intent_id: intent.id,
          p_user_id: intent.user_id,
          p_provider: intent.provider,
          p_offer_id: intent.offer_id,
          p_invoice_ref: order.data.invoiceRef,
        });
        if (binding.error) return response(503, { result: "storage_unavailable" });
        if (binding.data !== "bound" && binding.data !== "duplicate")
          return response(409, { result: "conflict" });
        if (now() >= intent.checkout_expires_ms) return checkoutProblem("expired");
        return response(200, {
          result: "pending_payment",
          orderId: intent.id,
          paymentUrl: order.data.paymentUrl,
        });
      } catch {
        return response(503, { result: "checkout_unavailable" });
      }
    },
    async webhook(request: Request) {
      if (!configured) return response(503, { result: "disabled" });
      if (request.method !== "POST") return response(405, { result: "method_not_allowed" });
      if (!sameSecret(request.headers.get("X-Api-Key"), deps.webhookKey!))
        return response(401, { result: "unauthenticated" });
      const body = await bodyJson(request);
      if (body.error)
        return response(body.error === "too_large" ? 413 : 400, { result: body.error });
      const shape = envelope.safeParse(body.data);
      if (!shape.success) return response(400, { result: "invalid_event" });
      const { eventType, event_type, invoiceId, contractId } = shape.data;
      if (
        (eventType && event_type && eventType !== event_type) ||
        (invoiceId && contractId && invoiceId !== contractId)
      ) {
        return response(400, { result: "ambiguous_event" });
      }
      const event = eventType ?? event_type;
      if (!event) return response(400, { result: "invalid_event" });
      // No legacy fallthrough, renewal, cancellation, refund, or upgrade grants.
      if (!INVOICE_EVENTS.has(event)) return response(202, { result: "ignored" });
      const ref = invoiceId ?? contractId;
      if (!ref) return response(400, { result: "invalid_event" });

      const result = await applyV2Invoice(ref, {
        enabled: true,
        rpc: (_name, args) =>
          deps.apply("record_billing_v2_verified_start_invoice", {
            ...args,
            p_invoice_ref: ref,
          }),
        verifyInvoice: async (invoiceRef) => {
          const proof = paidInvoice.safeParse(await provider.fetchInvoice(invoiceRef));
          if (!proof.success || proof.data.invoiceRef !== invoiceRef) return null;
          const input = proof.data;
          const stored = reservedIntent.safeParse(
            await deps.findIntent(provider.name, input.providerOrderId),
          );
          if (!stored.success) return null;
          const intent = stored.data;
          if (
            intent.provider !== provider.name ||
            !orderMatches(input, intent) ||
            input.paidAtMs < intent.checkout_created_ms ||
            input.paidAtMs >= intent.checkout_expires_ms ||
            input.paidAtMs > now()
          )
            return null;
          if (!intent.invoice_ref) throw new Error("invoice binding pending");
          if (intent.invoice_ref !== invoiceRef) return null;
          return {
            status: "paid",
            intentId: intent.id,
            provider: intent.provider,
            paymentId: input.paymentId,
            providerOrderId: input.providerOrderId,
            userId: intent.user_id,
            offerId: input.offerId,
            recurringContractId: input.recurringContractId,
            amountKopecks: input.amountKopecks,
            currency: input.currency,
            periodStartMs: input.periodStartMs,
            periodEndMs: input.periodEndMs,
            paidAtMs: input.paidAtMs,
          };
        },
      });
      const status = {
        applied: 200,
        duplicate: 200,
        unverified: 422,
        mismatch: 422,
        conflict: 409,
        legacy: 409,
        not_found: 404,
        not_yet_effective: 503,
        upgrade_unavailable: 503,
        disabled: 503,
        storage_unavailable: 503,
        verification_unavailable: 503,
      }[result];
      return response(status, { result });
    },
  };
}
