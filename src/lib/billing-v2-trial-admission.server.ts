import { createHash } from "node:crypto";
import { types } from "node:util";
import { z } from "zod";

export const TRIAL_UPLOAD_MAX_BYTES = 524_288_000;
const uuid = z.string().uuid();
const uploadInput = z.object({ uploadId: uuid }).strict();
const batchInput = z
  .object({
    requestId: uuid,
    lang: z.enum(["ru", "en"]),
    assets: z
      .array(z.object({ uploadId: uuid, hook: z.string().trim().min(1).max(2000) }).strict())
      .min(1)
      .max(5)
      .refine((assets) => new Set(assets.map((asset) => asset.uploadId)).size === assets.length),
  })
  .strict();

const verifiedIngress = z.object({
  actorId: uuid,
  uploadId: uuid,
  origin: z.literal("authenticated_direct_upload"),
  inspection: z.literal("valid_mp4"),
  objectId: uuid,
  version: z.string().min(1).max(160),
  sizeBytes: z.number().int().min(1).max(TRIAL_UPLOAD_MAX_BYTES),
});

const status = z.enum([
  "sealed",
  "queued",
  "duplicate",
  "limit",
  "unverified",
  "conflict",
  "disabled",
  "legacy",
  "unlimited",
  "not_enrolled",
  "invalid",
]);
export type BillingTrialAdmissionResult =
  z.infer<typeof status> | "unauthenticated" | "unavailable";
export type BillingTrialAdmissionRpc = (
  ...operation:
    | [
        "record_billing_v2_trial_upload",
        {
          p_user_id: string;
          p_upload_id: string;
          p_object_id: string;
          p_version: string;
          p_size: number;
          p_sha256: string;
        },
      ]
    | [
        "submit_billing_v2_trial_batch",
        {
          p_user_id: string;
          p_batch_id: string;
          p_lang: "ru" | "en";
          p_manifest: { uploadId: string; hook: string }[];
        },
      ]
) => PromiseLike<{ data: unknown; error: unknown }>;

type TrialIngress = {
  receipt: z.infer<typeof verifiedIngress>;
  /** Open the verified exact sealed version, without converting to a mutable public URL. */
  readBytes: () => AsyncIterable<Uint8Array>;
};
type Deps = {
  enabled?: boolean;
  authenticate: (request: Request) => Promise<string | null>;
  /** Trusted database read of both trial toggles. Check before any storage work. */
  admissionIsEnabled: () => Promise<boolean>;
  /**
   * Trusted ingress only. Resolve the persisted direct-upload session of this
   * member, validate the MP4 container, and copy it once to the sealed prefix.
   * Composed with stage storage; do not infer origin from a path, MIME, or UI checkbox.
   */
  finalizeOwnUpload: (subject: {
    userId: string;
    uploadId: string;
  }) => Promise<TrialIngress | null>;
  rpc: BillingTrialAdmissionRpc;
};

/** Isolated authenticated entry points; no existing upload/queue route imports this module. */
export function createBillingTrialAdmission(deps: Deps) {
  async function identify(request: Request) {
    return uuid.safeParse(await deps.authenticate(request));
  }

  async function rpc(
    ...operation: Parameters<BillingTrialAdmissionRpc>
  ): Promise<BillingTrialAdmissionResult> {
    const { data, error } = await deps.rpc(...operation);
    const parsed = status.safeParse(data);
    return !error && parsed.success ? parsed.data : "unavailable";
  }

  return {
    async seal(request: Request, body: unknown): Promise<BillingTrialAdmissionResult> {
      if (deps.enabled !== true) return "disabled";
      if (request.method !== "POST") return "invalid";
      try {
        const owner = await identify(request);
        if (!owner.success) return "unauthenticated";
        const input = uploadInput.safeParse(body);
        if (!input.success) return "invalid";
        if ((await deps.admissionIsEnabled()) !== true) return "disabled";
        const proof = await deps.finalizeOwnUpload({
          userId: owner.data,
          uploadId: input.data.uploadId,
        });
        const parsed = verifiedIngress.safeParse(proof?.receipt);
        if (
          !proof ||
          !parsed.success ||
          parsed.data.actorId !== owner.data ||
          parsed.data.uploadId !== input.data.uploadId
        )
          return "unverified";
        const digest = createHash("sha256");
        let numBytes = 0;
        for await (const chunk of proof.readBytes()) {
          if (!types.isUint8Array(chunk)) return "unverified";
          numBytes += chunk.byteLength;
          if (numBytes > parsed.data.sizeBytes) return "unverified";
          digest.update(chunk);
        }
        if (numBytes !== parsed.data.sizeBytes) return "unverified";
        return await rpc("record_billing_v2_trial_upload", {
          p_user_id: owner.data,
          p_upload_id: parsed.data.uploadId,
          p_object_id: parsed.data.objectId,
          p_version: parsed.data.version,
          p_size: parsed.data.sizeBytes,
          p_sha256: digest.digest("hex"),
        });
      } catch {
        return "unavailable";
      }
    },
    async submit(request: Request, body: unknown): Promise<BillingTrialAdmissionResult> {
      if (deps.enabled !== true) return "disabled";
      if (request.method !== "POST") return "invalid";
      try {
        const owner = await identify(request);
        if (!owner.success) return "unauthenticated";
        const input = batchInput.safeParse(body);
        if (!input.success) return "invalid";
        return await rpc("submit_billing_v2_trial_batch", {
          p_user_id: owner.data,
          p_batch_id: input.data.requestId,
          p_lang: input.data.lang,
          p_manifest: input.data.assets,
        });
      } catch {
        return "unavailable";
      }
    },
  };
}
