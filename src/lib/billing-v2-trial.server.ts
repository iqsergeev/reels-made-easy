import { z } from "zod";

const uuid = z.string().uuid();
const identity = z.object({ userId: uuid, batchId: uuid }).strict();
const reservation = identity.extend({
  // Only from the server-verified upload manifest (never client assets, paths or filenames).
  verifiedUploadAssetIds: z
    .array(uuid)
    .min(1)
    .max(5)
    .refine((ids) => new Set(ids).size === ids.length),
});
const output = z
  .object({
    sequence: z.number().int().min(1).max(5),
    object_path: z.string().min(1).max(700),
    hook_text: z.string().max(2000),
  })
  .strict();
const completion = identity.extend({
  outputs: z
    .array(output)
    .min(1)
    .max(5)
    .refine((outputs) => new Set(outputs.map((item) => item.sequence)).size === outputs.length),
});
const status = z.enum([
  "reserved",
  "settled",
  "released",
  "duplicate",
  "limit",
  "legacy",
  "unlimited",
  "disabled",
  "ineligible",
  "not_enrolled",
  "not_found",
  "conflict",
  "pending",
  "unverifiable",
]);
export type BillingTrialResult = z.infer<typeof status> | "invalid" | "storage_unavailable";

type SubjectArgs = { p_user_id: string; p_batch_id: string };
export type BillingTrialRpc = (
  ...operation:
    | ["reserve_billing_v2_trial_reels", SubjectArgs & { p_verified_upload_asset_ids: string[] }]
    | ["complete_billing_v2_trial_reels", SubjectArgs & { p_outputs: z.infer<typeof output>[] }]
    | ["settle_billing_v2_trial_reels" | "cancel_billing_v2_trial_reels", SubjectArgs]
) => PromiseLike<{ data: unknown; error: unknown }>;

type TrialDeps = { enabled?: boolean; rpc: BillingTrialRpc };

/** No live callers. Use only after authenticated admission/worker handling. */
export function createBillingTrialAdapter(deps: TrialDeps) {
  async function run(...operation: Parameters<BillingTrialRpc>): Promise<BillingTrialResult> {
    try {
      const { data, error } = await deps.rpc(...operation);
      const parsed = status.safeParse(data);
      return !error && parsed.success ? parsed.data : "storage_unavailable";
    } catch {
      return "storage_unavailable";
    }
  }

  return {
    /** Atomically reserve all slots for a complete but not yet executable job manifest. */
    async reserve(input: unknown): Promise<BillingTrialResult> {
      if (deps.enabled !== true) return "disabled";
      const result = reservation.safeParse(input);
      if (!result.success) return "invalid";
      return run("reserve_billing_v2_trial_reels", {
        p_user_id: result.data.userId,
        p_batch_id: result.data.batchId,
        p_verified_upload_asset_ids: result.data.verifiedUploadAssetIds,
      });
    },
    /** Call instead of the legacy completion RPC only for a reserved trial job. */
    async complete(input: unknown): Promise<BillingTrialResult> {
      if (deps.enabled !== true) return "disabled";
      const result = completion.safeParse(input);
      if (!result.success) return "invalid";
      return run("complete_billing_v2_trial_reels", {
        p_user_id: result.data.userId,
        p_batch_id: result.data.batchId,
        p_outputs: result.data.outputs,
      });
    },
    /** Read actual stored outputs and release only verified terminal failures/skipped outputs. */
    async settle(input: unknown): Promise<BillingTrialResult> {
      if (deps.enabled !== true) return "disabled";
      const result = identity.safeParse(input);
      if (!result.success) return "invalid";
      return run("settle_billing_v2_trial_reels", {
        p_user_id: result.data.userId,
        p_batch_id: result.data.batchId,
      });
    },
    /** Only for an authorized cancellation before a worker has claimed the batch. */
    async cancel(input: unknown): Promise<BillingTrialResult> {
      if (deps.enabled !== true) return "disabled";
      const result = identity.safeParse(input);
      if (!result.success) return "invalid";
      return run("cancel_billing_v2_trial_reels", {
        p_user_id: result.data.userId,
        p_batch_id: result.data.batchId,
      });
    },
  };
}
