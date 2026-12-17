import { isConfirmedMonthlyInterval } from "./billing-v2-provider-period";
import { z } from "zod";
import { bodyJson, sameSecret } from "./billing-v2-checkout.server";

const id = z
  .string()
  .min(1)
  .max(200)
  .refine((value) => value === value.trim());
const namespace = z.string().regex(/^sandbox-[a-z0-9-]{1,32}$/);
const millis = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const envelope = z.object({
  eventType: id.optional(),
  event_type: id.optional(),
  invoiceId: id.optional(),
  contractId: id.optional(),
  contractRef: id.optional(),
});
const paidRenewal = z
  .object({
    invoiceRef: id,
    status: z.literal("paid"),
    chargeKind: z.literal("renewal_monthly"),
    contractId: id,
    paymentId: id,
    offerId: id,
    amountKopecks: z.union([z.literal(169_000), z.literal(499_000)]),
    currency: z.literal("RUB"),
    periodStartMs: millis,
    periodEndMs: millis,
    paidAtMs: millis,
  })
  .refine(
    (proof) =>
      isConfirmedMonthlyInterval(proof.periodStartMs, proof.periodEndMs) &&
      proof.paidAtMs < proof.periodEndMs,
  );
const verifiedCancellation = z.object({
  contractRef: id,
  contractId: id,
  renewalStatus: z.literal("cancelled"),
  cancelledAtMs: millis,
  paidThroughMs: millis,
});
const rpcResult = z.enum([
  "applied",
  "duplicate",
  "pending",
  "conflict",
  "out_of_order",
  "stale",
  "mismatch",
  "disabled",
  "legacy",
  "not_found",
  "no_pending",
  "cancelled",
  "not_yet_effective",
]);
const accessResult = z.discriminatedUnion("state", [
  z.object({ state: z.literal("disabled") }),
  z.object({ state: z.literal("legacy") }),
  z.object({ state: z.literal("free"), plan: z.literal("free"), credits: z.literal(0) }),
  z.object({
    state: z.literal("expired"),
    plan: z.literal("free"),
    credits: z.literal(0),
    expiresAtMs: millis,
  }),
  ...(["active", "ending"] as const).map((state) =>
    z.object({
      state: z.literal(state),
      plan: z.enum(["basic", "full"]),
      credits: z.number().int().min(0).max(2500),
      expiresAtMs: millis,
    }),
  ),
]);
type Contract = { p_provider: string; p_contract: string };
export type BillingV2RecurringRpc = (
  ...operation:
    | [
        "record_billing_v2_verified_renewal",
        Contract & {
          p_payment_id: string;
          p_invoice_ref: string;
          p_offer_id: string;
          p_amount: number;
          p_currency: "RUB";
          p_start: number;
          p_end: number;
          p_paid_at: number;
        },
      ]
    | [
        "record_billing_v2_verified_cancellation",
        Contract & { p_cancelled_at: number; p_paid_through: number },
      ]
    | ["finalize_billing_v2_renewal", Contract]
    | ["get_billing_v2_recurring_access", { p_user_id: string }]
) => PromiseLike<{ data: unknown; error: unknown }>;
type Deps = {
  enabled?: boolean;
  webhookKey?: string;
  provider: {
    mode: "sandbox";
    name: string;
    /** Return authenticated provider state, not data copied from the raw callback. */
    fetchInvoice: (invoiceRef: string) => Promise<unknown>;
    fetchContract: (contractRef: string) => Promise<unknown>;
  };
  rpc: BillingV2RecurringRpc;
};
const renewalEvent = new Set(["subscription.recurring.payment.success", "invoice.renewal.paid"]);

function response(status: number, result: string) {
  return Response.json({ result }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Default-off sandbox-only lifecycle. Not routed and ships no provider client or scheduler. */
export function createBillingV2Recurring(deps: Deps) {
  const { provider, webhookKey } = deps;
  const configured =
    deps.enabled === true &&
    provider.mode === "sandbox" &&
    namespace.safeParse(provider.name).success &&
    typeof webhookKey === "string" &&
    webhookKey.length >= 32;

  async function write(...operation: Parameters<BillingV2RecurringRpc>) {
    try {
      const { data, error } = await deps.rpc(...operation);
      const parsed = rpcResult.safeParse(data);
      return !error && parsed.success ? parsed.data : "storage_unavailable";
    } catch {
      return "storage_unavailable";
    }
  }

  return {
    async webhook(request: Request) {
      if (!configured) return response(503, "disabled");
      if (request.method !== "POST") return response(405, "method_not_allowed");
      if (!sameSecret(request.headers.get("X-Api-Key"), webhookKey!))
        return response(401, "unauthenticated");
      const body = await bodyJson(request);
      if (body.error) return response(body.error === "too_large" ? 413 : 400, body.error);
      const parsed = envelope.safeParse(body.data);
      if (!parsed.success) return response(400, "invalid_event");
      const msg = parsed.data;
      if (msg.eventType && msg.event_type && msg.eventType !== msg.event_type)
        return response(400, "ambiguous_event");
      const event = msg.eventType ?? msg.event_type;
      if (!event) return response(400, "invalid_event");

      let result: Awaited<ReturnType<typeof write>>;
      try {
        if (renewalEvent.has(event)) {
          if (msg.invoiceId && msg.contractId && msg.invoiceId !== msg.contractId)
            return response(400, "ambiguous_event");
          const ref = msg.invoiceId ?? msg.contractId;
          if (!ref) return response(400, "invalid_event");
          const proof = paidRenewal.safeParse(await provider.fetchInvoice(ref));
          if (!proof.success || proof.data.invoiceRef !== ref) return response(422, "unverified");
          const p = proof.data;
          result = await write("record_billing_v2_verified_renewal", {
            p_provider: provider.name,
            p_contract: p.contractId,
            p_payment_id: p.paymentId,
            p_invoice_ref: p.invoiceRef,
            p_offer_id: p.offerId,
            p_amount: p.amountKopecks,
            p_currency: p.currency,
            p_start: p.periodStartMs,
            p_end: p.periodEndMs,
            p_paid_at: p.paidAtMs,
          });
        } else if (event === "subscription.cancelled") {
          if (msg.contractRef && msg.contractId && msg.contractRef !== msg.contractId)
            return response(400, "ambiguous_event");
          const ref = msg.contractRef ?? msg.contractId;
          if (!ref) return response(400, "invalid_event");
          const proof = verifiedCancellation.safeParse(await provider.fetchContract(ref));
          if (!proof.success || proof.data.contractRef !== ref) return response(422, "unverified");
          result = await write("record_billing_v2_verified_cancellation", {
            p_provider: provider.name,
            p_contract: proof.data.contractId,
            p_cancelled_at: proof.data.cancelledAtMs,
            p_paid_through: proof.data.paidThroughMs,
          });
        } else {
          // No legacy fallthrough and no handling for reversal/upgrade.
          return response(202, "ignored");
        }
      } catch {
        return response(503, "verification_unavailable");
      }
      const code = {
        applied: 200,
        duplicate: 200,
        cancelled: 200,
        pending: 202,
        no_pending: 202,
        stale: 409,
        conflict: 409,
        mismatch: 422,
        legacy: 409,
        not_found: 404,
        disabled: 503,
        out_of_order: 503,
        not_yet_effective: 503,
        storage_unavailable: 503,
      }[result];
      return response(code, result);
    },

    /** Sandbox-only reconciliation of one known contract. No automatic job or live routes. */
    async finalizeKnownContract(contractId: string) {
      if (!configured) return "disabled";
      if (!id.safeParse(contractId).success) return "not_found";
      return write("finalize_billing_v2_renewal", {
        p_provider: provider.name,
        p_contract: contractId,
      });
    },

    /** Authenticated cabinet reads only: caller must supply its server-verified subject. */
    async accessForVerifiedUser(userId: string) {
      if (!configured) return { state: "disabled" } as const;
      if (!z.string().uuid().safeParse(userId).success) return { state: "unavailable" } as const;
      try {
        const { data, error } = await deps.rpc("get_billing_v2_recurring_access", {
          p_user_id: userId,
        });
        const parsed = accessResult.safeParse(data);
        return !error && parsed.success ? parsed.data : ({ state: "unavailable" } as const);
      } catch {
        return { state: "unavailable" } as const;
      }
    },
  };
}
