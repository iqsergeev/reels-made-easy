import { z } from "zod";
import type { CreditsSummary } from "./credits";
import { resolveV2Rights, V2_PLANS, type V2PaidPlan } from "./billing-v2-policy";
import {
  createBillingV2CheckoutHandlers,
  type BillingV2CheckoutDeps,
  bodyJson,
} from "./billing-v2-checkout.server";

const uuid = z.string().uuid();
const n = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const memberSchema = z
  .object({
    user_id: uuid,
    plan: z.enum(["free", "basic", "full"]),
    version: n,
    start_ms: n.nullable(),
    end_ms: n.nullable(),
    balance: n.max(2500),
    allowance: n.max(2500),
    trial_enabled: z.boolean(),
    trial_successful: n,
    trial_reserved: n,
  })
  .refine(
    (m) =>
      m.balance <= m.allowance &&
      (m.plan === "free"
        ? m.version === 0 && m.start_ms === null && m.end_ms === null && m.allowance === 0
        : m.version > 0 &&
          m.start_ms !== null &&
          m.end_ms !== null &&
          m.start_ms < m.end_ms &&
          m.end_ms <= 8_640_000_000_000_000 &&
          (m.plan === "full" || m.allowance === 0)),
  );
export type ReleaseMember = z.infer<typeof memberSchema>;
export type BillingReleaseDecision =
  | { kind: "legacy" }
  | { kind: "unavailable" }
  | {
      kind: "v2";
      plan: "free" | V2PaidPlan;
      initialCheckout: boolean;
      remainingTrial: number;
      unlimitedBackings: boolean;
      meteredGeneration: boolean;
      credits: CreditsSummary | null;
    };
export type BillingReleaseSubject =
  { userId: string; email?: never } | { email: string; userId?: never };
export type BillingReleaseRpc = (
  name: "read_billing_v2_release_member",
  args: { p_user_id: string | null; p_email: string | null },
) => PromiseLike<{ data: unknown; error: unknown }>;

/** Deliberately no production flag while a provider and its contract remain unverified. */
export function billingV2SandboxEnabled(value: unknown): boolean {
  return value === "sandbox";
}

export async function resolveBillingRelease(
  enabled: boolean,
  subject: BillingReleaseSubject,
  rpc: BillingReleaseRpc,
  now = Date.now(),
): Promise<BillingReleaseDecision> {
  if (!enabled) return { kind: "legacy" };
  try {
    const { data, error } = await rpc("read_billing_v2_release_member", {
      p_user_id: subject.userId ?? null,
      p_email: subject.email ?? null,
    });
    if (error) return { kind: "unavailable" };
    if (data === "legacy") return { kind: "legacy" };
    const validated = memberSchema.safeParse(data);
    if (!validated.success) return { kind: "unavailable" };
    const m = validated.data;
    if (subject.userId && subject.userId !== m.user_id) return { kind: "unavailable" };
    const account =
      m.plan === "free"
        ? ({ cohort: "v2", plan: "free" } as const)
        : ({
            cohort: "v2",
            plan: m.plan,
            period: { startMs: m.start_ms!, endMs: m.end_ms! },
          } as const);
    const rights = resolveV2Rights(account, now, {
      successful: m.trial_successful,
      reserved: m.trial_reserved,
    });
    if (rights.cohort !== "v2") return { kind: "unavailable" };
    return {
      kind: "v2",
      plan: rights.plan,
      initialCheckout: m.plan === "free" && m.version === 0,
      remainingTrial:
        m.trial_enabled && typeof rights.backedReels === "number" ? rights.backedReels : 0,
      unlimitedBackings: rights.backedReels === "unlimited",
      meteredGeneration: rights.canUseCreditGeneration && m.balance > 0,
      credits:
        rights.showCreditBalance && m.end_ms !== null
          ? {
              balance: m.balance,
              allowance: m.allowance,
              periodEnd: new Date(m.end_ms).toISOString(),
            }
          : null,
    };
  } catch {
    return { kind: "unavailable" };
  }
}

function json(status: number, payload: Record<string, unknown>) {
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store" } });
}

const admissionInput = z
  .object({
    batchId: uuid,
    lang: z.enum(["ru", "en"]),
    assets: z
      .array(z.object({ uploadId: uuid, hook: z.string().trim().min(1).max(600) }).strict())
      .min(1)
      .max(5),
  })
  .strict();
type CandidateDeps = {
  enabled: boolean;
  checkout: Omit<BillingV2CheckoutDeps, "enabled">;
  read: BillingReleaseRpc;
  /** Existing SQL admission is the authoritative capacity/ownership check. */
  admit: (args: z.infer<typeof admissionInput> & { userId: string }) => Promise<string>;
};

export function createBillingV2ReleaseCandidate(deps: CandidateDeps) {
  const checkout = createBillingV2CheckoutHandlers({ ...deps.checkout, enabled: deps.enabled });
  const now = deps.checkout.now ?? Date.now;
  async function identify(request: Request) {
    try {
      const match = uuid.safeParse(await deps.checkout.authenticate(request));
      return match.success ? match.data : null;
    } catch {
      return null;
    }
  }
  async function guard(request: Request) {
    if (!deps.enabled) return { response: json(503, { result: "disabled" }) };
    const userId = await identify(request);
    if (!userId) return { response: json(401, { result: "unauthenticated" }) };
    const decision = await resolveBillingRelease(true, { userId }, deps.read, now());
    if (decision.kind === "unavailable") return { response: json(503, { result: "unavailable" }) };
    if (decision.kind === "legacy") return { response: json(409, { result: "legacy" }) };
    return { userId, decision };
  }
  return {
    async describe(request: Request) {
      const g = await guard(request);
      if ("response" in g) return g.response!;
      return json(200, {
        ...g.decision,
        offers: V2_PLANS,
        checkoutAvailable: g.decision.initialCheckout && checkout.available,
        upgradeAvailable: false,
      });
    },
    async checkout(request: Request) {
      const g = await guard(request);
      if ("response" in g) return g.response!;
      if (!g.decision.initialCheckout) return json(409, { result: "already_subscribed" });
      // Legacy and unknown membership never reaches the provider.
      return createBillingV2CheckoutHandlers({
        ...deps.checkout,
        enabled: deps.enabled,
        authenticate: async () => g.userId,
      }).checkout(request);
    },
    webhook: checkout.webhook,
    async admitBackings(request: Request) {
      if (request.method !== "POST") return json(405, { result: "method_not_allowed" });
      const g = await guard(request);
      if ("response" in g) return g.response!;
      const body = await bodyJson(request);
      const parsed = admissionInput.safeParse(body.data);
      if (!parsed.success) return json(422, { result: "invalid" });
      const { assets } = parsed.data;
      if (assets.length !== new Set(assets.map((asset) => asset.uploadId)).size)
        return json(422, { result: "invalid" });
      if (!g.decision.unlimitedBackings && assets.length > g.decision.remainingTrial) {
        return json(409, { result: "trial_limit" });
      }
      try {
        const result = await deps.admit({ userId: g.userId, ...parsed.data });
        const status =
          result === "queued" || result === "unlimited" || result === "duplicate"
            ? 200
            : result === "disabled" || result === "unavailable"
              ? 503
              : 409;
        return json(status, { result });
      } catch {
        return json(503, { result: "unavailable" });
      }
    },
  };
}

/** In the app, the default never imports a privileged client or touches v2 tables. */
export async function resolveAppBillingRelease(subject: BillingReleaseSubject) {
  if (!billingV2SandboxEnabled(process.env["XREELS_BILLING_V2_RELEASE_MODE"]))
    return { kind: "legacy" } as const;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return resolveBillingRelease(true, subject, (name, args) =>
      supabaseAdmin.rpc(name as never, args as never),
    );
  } catch {
    return { kind: "unavailable" } as const;
  }
}
