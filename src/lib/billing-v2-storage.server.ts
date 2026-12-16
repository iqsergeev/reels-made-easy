import { z } from "zod";

export const APPLY_V2_INVOICE_RPC = "apply_billing_v2_verified_invoice" as const;
const safeInteger = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const boundedId = z.string().trim().min(1).max(200);
const paidInvoice = z
  .object({
    status: z.literal("paid"),
    intentId: z.string().uuid(),
    provider: z.string().trim().min(1).max(40),
    paymentId: boundedId,
    providerOrderId: boundedId,
    userId: z.string().uuid(),
    offerId: boundedId,
    recurringContractId: boundedId,
    amountKopecks: safeInteger.max(499_000),
    currency: z.literal("RUB"),
    periodStartMs: safeInteger,
    periodEndMs: safeInteger,
    paidAtMs: safeInteger,
  })
  .refine((p) => p.amountKopecks > 0 && p.periodEndMs > p.periodStartMs);

type InvoiceRpcArgs = {
  p_intent_id: string;
  p_provider: string;
  p_payment_id: string;
  p_provider_order_id: string;
  p_user_id: string;
  p_offer_id: string;
  p_recurring_contract_id: string;
  p_amount_kopecks: number;
  p_currency: "RUB";
  p_period_start_ms: number;
  p_period_end_ms: number;
  p_paid_at_ms: number;
};

const dbResult = z.enum([
  "applied",
  "duplicate",
  "mismatch",
  "not_found",
  "conflict",
  "legacy",
  "not_yet_effective",
  "upgrade_unavailable",
  "disabled",
]);
export type ApplyV2InvoiceResult =
  z.infer<typeof dbResult> | "unverified" | "verification_unavailable" | "storage_unavailable";

export type V2InvoiceRpc = (
  name: typeof APPLY_V2_INVOICE_RPC,
  args: InvoiceRpcArgs,
) => PromiseLike<{ data: unknown; error: unknown }>;

type ApplyV2InvoiceDeps = {
  /** App gate in addition to the database gate; do not bind this to user input. */
  readonly enabled: boolean;
  /**
   * Server-only provider adapter. Fetch and verify the paid invoice, bind its
   * verified order/offer/contract and subject to an internal checkout intent.
   * For invalid, unpaid or unmatched invoices, return null.
   * Never echo the body of a webhook through this interface.
   */
  readonly verifyInvoice: (providerInvoiceRef: string) => Promise<unknown>;
  readonly rpc: V2InvoiceRpc;
};

/** No live callers: safely connect a provider only after verifying the adapter in staging. */
export async function applyV2Invoice(
  providerInvoiceRef: string,
  deps: ApplyV2InvoiceDeps,
): Promise<ApplyV2InvoiceResult> {
  if (!deps.enabled) return "disabled";
  const ref = boundedId.safeParse(providerInvoiceRef);
  if (!ref.success) return "unverified";

  let raw: unknown;
  try {
    raw = await deps.verifyInvoice(ref.data);
  } catch {
    return "verification_unavailable";
  }
  const verified = paidInvoice.safeParse(raw);
  if (!verified.success) return "unverified";
  const invoice = verified.data;
  try {
    const { data, error } = await deps.rpc(APPLY_V2_INVOICE_RPC, {
      p_intent_id: invoice.intentId,
      p_provider: invoice.provider,
      p_payment_id: invoice.paymentId,
      p_provider_order_id: invoice.providerOrderId,
      p_user_id: invoice.userId,
      p_offer_id: invoice.offerId,
      p_recurring_contract_id: invoice.recurringContractId,
      p_amount_kopecks: invoice.amountKopecks,
      p_currency: invoice.currency,
      p_period_start_ms: invoice.periodStartMs,
      p_period_end_ms: invoice.periodEndMs,
      p_paid_at_ms: invoice.paidAtMs,
    });
    const parsed = dbResult.safeParse(data);
    return !error && parsed.success ? parsed.data : "storage_unavailable";
  } catch {
    return "storage_unavailable";
  }
}
