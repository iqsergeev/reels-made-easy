import { z } from "zod";

/** Only operations already metered by the existing OKI / MCP paths are in scope. */
export const V2_METERED_KINDS = ["oki_chat", "oki_voice", "oki_sales", "mcp_hooks"] as const;
const request = z
  .object({
    userId: z.string().uuid(),
    operationId: z.string().uuid(),
    kind: z.enum(V2_METERED_KINDS),
    /** Server digest of the immutable work manifest bound to this operation ID. */
    fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
    /** Proven server-side maximum quote, not an amount supplied by the browser. */
    maxCredits: z.number().int().min(1).max(2500),
  })
  .strict();
export type V2UsageOperation = z.infer<typeof request>;

type Subject = {
  p_user_id: string;
  p_operation_id: string;
  p_kind: V2UsageOperation["kind"];
  p_fingerprint: string;
};
export type V2UsageRpc = (
  ...operation:
    | ["reserve_billing_v2_credit_usage", Subject & { p_max: number }]
    | ["settle_billing_v2_credit_usage", Subject & { p_actual: number }]
) => PromiseLike<{ data: unknown; error: unknown }>;

const result = z.enum([
  "reserved",
  "settled",
  "disabled",
  "invalid",
  "not_found",
  "not_eligible",
  "legacy_conflict",
  "insufficient",
  "in_progress",
  "duplicate",
  "conflict",
]);
export type V2UsageStatus = z.infer<typeof result> | "storage_unavailable";

type Options = {
  /** No live mode. Production paths do not import or call this adapter. */
  mode?: "sandbox";
  enabled: boolean;
  rpc: V2UsageRpc;
};
function subject(p: V2UsageOperation): Subject {
  return {
    p_user_id: p.userId,
    p_operation_id: p.operationId,
    p_kind: p.kind,
    p_fingerprint: p.fingerprint,
  };
}

export function createV2CreditUsageAdapter({ mode, enabled, rpc }: Options) {
  async function service(...args: Parameters<V2UsageRpc>): Promise<V2UsageStatus> {
    try {
      const { data, error } = await rpc(...args);
      const status = result.safeParse(data);
      return !error && status.success ? status.data : "storage_unavailable";
    } catch {
      return "storage_unavailable";
    }
  }

  return {
    async reserve(input: unknown): Promise<V2UsageStatus> {
      if (mode !== "sandbox" || !enabled) return "disabled";
      const parsed = request.safeParse(input);
      if (!parsed.success) return "invalid";
      const op = parsed.data;
      return service("reserve_billing_v2_credit_usage", { ...subject(op), p_max: op.maxCredits });
    },
    async settle(input: unknown, credits: unknown): Promise<V2UsageStatus> {
      if (mode !== "sandbox" || !enabled) return "disabled";
      const parsed = request.safeParse(input);
      if (
        !parsed.success ||
        typeof credits !== "number" ||
        !Number.isInteger(credits) ||
        credits < 0 ||
        credits > parsed.data.maxCredits
      )
        return "invalid";
      return service("settle_billing_v2_credit_usage", {
        ...subject(parsed.data),
        p_actual: credits,
      });
    },
  };
}

type Dispatch<T> =
  | { kind: "completed"; credits: number; value: T }
  /** Allowed only with proof that no metered provider operation occurred. */
  | { kind: "not_started" }
  | { kind: "unknown" };

/**
 * Staging seam: local harness dispatches a fake provider. Real OKI/MCP are not
 * connected; the caller will need authoritative maximums and durable outcomes.
 */
export async function runV2MeteredOperation<T>(
  adapter: ReturnType<typeof createV2CreditUsageAdapter>,
  operation: V2UsageOperation,
  run: (idempotencyKey: string) => Promise<Dispatch<T>>,
): Promise<
  | { kind: "completed"; credits: number; value: T }
  | { kind: "not_started" | "reconciliation_required" | V2UsageStatus }
> {
  const reserved = await adapter.reserve(operation);
  if (reserved !== "reserved") return { kind: reserved };
  let output: Dispatch<T>;
  try {
    output = await run(operation.operationId);
  } catch {
    return { kind: "reconciliation_required" };
  }
  if (output.kind === "unknown") return { kind: "reconciliation_required" };
  if (
    output.kind === "completed" &&
    (!Number.isInteger(output.credits) ||
      output.credits < 1 ||
      output.credits > operation.maxCredits)
  )
    return { kind: "reconciliation_required" };
  const settled = await adapter.settle(
    operation,
    output.kind === "not_started" ? 0 : output.credits,
  );
  if (settled !== "settled" && settled !== "duplicate") return { kind: "reconciliation_required" };
  return output;
}
