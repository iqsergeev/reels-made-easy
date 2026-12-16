import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { AuthorContext, AuthorContextInput, AuthorScope } from "./author-context";
import { authorScopeKey } from "./author-context";
import { loadDailyScriptContext } from "./daily-script-context.server";
import type { GatewayCall } from "./ai-models";
import { selectedDailyTopics } from "./daily-script-topics";
import { buildDailyModelRequest, type DailyModelRequest } from "./daily-script-model.server";
import { dailyBatchKey, dailyPrompt, presentDailyScripts, type DailyScript } from "./daily-scripts";
import { DAILY_CANARY_MODEL } from "./daily-script-canary-policy";

const uuid = z.string().uuid();
const jobs = z
  .array(
    z.object({
      id: uuid,
      lease_token: uuid,
      user_id: uuid,
      account_key: z.string().regex(/^(?:author|instagram:[A-Za-z0-9_-]{1,64})$/u),
      local_day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
      daily_count: z.number().int().min(1).max(3),
      selected_topics: z.array(z.string().max(80)).max(3),
      source_mode: z.literal("memory"),
      lang: z.enum(["ru", "en"]),
      time_zone: z.string().min(1).max(64),
    }),
  )
  .max(5);
type Lease = z.infer<typeof jobs>[number];
type LeaseArgs = { p_id: string; p_token: string };

export type DailyScriptWorkerRpc = (
  ...operation:
    | ["claim_daily_script_jobs", Record<string, never>]
    | ["begin_daily_script_job" | "hold_daily_script_job", LeaseArgs]
    | ["finish_daily_script_job", LeaseArgs & { p_scripts: DailyScript[] }]
) => PromiseLike<{ data: unknown; error: unknown }>;

type PolicyRequest = {
  scope: AuthorScope;
  localDay: string;
  count: number;
  key: string;
  sourceMode: "memory";
};
type Dependencies = {
  enabled?: boolean;
  schedulerToken?: string;
  provider?: {
    mode: "sandbox" | "metered-xai";
    model: GatewayCall;
    dispatch: (request: DailyModelRequest, key: string) => Promise<string>;
  };
  /** Entitlement and usage admission before work. Never charge in this preflight. */
  authorize?: (request: PolicyRequest) => Promise<"allowed" | "denied">;
  context: (request: AuthorContextInput) => Promise<AuthorContext | null>;
  rpc: DailyScriptWorkerRpc;
};

function authentic(request: Request, password: string) {
  const given = request.headers.get("authorization") ?? "";
  const a = Buffer.from(given);
  const b = Buffer.from("Bearer " + password);
  return a.length === b.length && timingSafeEqual(a, b);
}
function response(status: number, body: Record<string, string | number>) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Authenticate before opening the elevated data connection. */
export function dailyScriptTickFailure(request: Request, password: string): Response | null {
  if (request.method !== "POST") return response(405, { state: "method_not_allowed" });
  if (!authentic(request, password)) return response(401, { state: "unauthorized" });
  if (request.body !== null) return response(400, { state: "unexpected_body" });
  return null;
}

/** Scheduler core. Never takes user, account or model input from HTTP. */
export function createDailyScriptWorker(deps: Dependencies) {
  const { provider, authorize, schedulerToken } = deps;
  const configured =
    deps.enabled === true &&
    provider?.model?.surface === "responses" &&
    ((provider.mode === "sandbox" && /^sandbox\/[a-z0-9._-]{1,60}$/u.test(provider.model.model)) ||
      (provider.mode === "metered-xai" && provider.model.model === DAILY_CANARY_MODEL)) &&
    typeof provider.dispatch === "function" &&
    typeof authorize === "function" &&
    typeof schedulerToken === "string" &&
    schedulerToken.length >= 32;

  async function rpc(...operation: Parameters<DailyScriptWorkerRpc>) {
    const { data, error } = await deps.rpc(...operation);
    if (error) throw new Error("daily worker storage error");
    return data;
  }
  async function hold(args: LeaseArgs) {
    // Lost completion ACK or storage outage never permits a new model call for this job.
    try {
      await rpc("hold_daily_script_job", args);
    } catch {
      /* recovery is fail-closed */
    }
  }

  async function process(job: Lease) {
    const args = { p_id: job.id, p_token: job.lease_token };
    const scope = {
      userId: job.user_id,
      accountId: job.account_key === "author" ? null : job.account_key.slice("instagram:".length),
    };
    const topics = selectedDailyTopics.safeParse(job.selected_topics);
    if (authorScopeKey(scope) !== job.account_key || !topics.success) {
      await hold(args);
      return "skipped" as const;
    }
    const plan = {
      user_id: job.user_id,
      account_key: job.account_key,
      local_day: job.local_day,
      daily_count: job.daily_count,
      time_zone: job.time_zone,
      lang: job.lang,
    };
    const key = dailyBatchKey(plan);
    const contextRequest = {
      ...scope,
      format: "script",
      purpose: "daily",
      lang: job.lang,
    } as const;
    let attempted = false;
    try {
      if (
        (await authorize!({
          scope,
          count: job.daily_count,
          localDay: job.local_day,
          key,
          sourceMode: job.source_mode,
        })) !== "allowed"
      ) {
        await hold(args);
        return "skipped" as const;
      }
      const context = await deps.context(contextRequest);
      if (!context) {
        await hold(args);
        return "skipped" as const;
      }
      const request = buildDailyModelRequest(
        provider!.model,
        scope,
        dailyPrompt(plan, context, topics.data),
        job.daily_count,
      );
      // Mark started and reserve the delivery row atomically. An uncertain RPC
      // ACK cannot dispatch; a recovered started job is never re-leased.
      attempted = true;
      if ((await rpc("begin_daily_script_job", args)) !== "begun") {
        await hold(args);
        return "skipped" as const;
      }
      const raw = await provider!.dispatch(request, key);
      const scripts =
        raw && raw.length <= 65536
          ? presentDailyScripts(JSON.parse(raw) as unknown, job.daily_count)
          : null;
      const current = scripts ? await deps.context(contextRequest) : null;
      if (
        !scripts ||
        current?.input !== context.input ||
        current.instructions !== context.instructions
      ) {
        await hold(args);
        return "needsReview" as const;
      }
      if ((await rpc("finish_daily_script_job", { ...args, p_scripts: scripts })) !== "ready") {
        await hold(args);
        return "needsReview" as const;
      }
      return "ready" as const;
    } catch {
      await hold(args);
      return attempted ? ("needsReview" as const) : ("skipped" as const);
    }
  }

  return async (request: Request): Promise<Response> => {
    if (!configured) return response(503, { state: "disabled" });
    const rejection = dailyScriptTickFailure(request, schedulerToken!);
    if (rejection) return rejection;
    try {
      const claimed = await rpc("claim_daily_script_jobs", {});
      if (claimed === null) return response(503, { state: "disabled" });
      const parsed = jobs.safeParse(claimed);
      if (!parsed.success) return response(503, { state: "unavailable" });
      const counters = { ready: 0, skipped: 0, needsReview: 0 };
      // Claims are bounded by DB policy (at most five). Start leases together
      // rather than burning later leases behind a slow preceding provider.
      for (const outcome of await Promise.all(parsed.data.map(process))) counters[outcome]++;
      return response(200, { state: "ok", ...counters });
    } catch {
      return response(503, { state: "unavailable" });
    }
  };
}

/** Bind only on a trusted isolated worker, using a service-role instance. */
export function createDailyScriptWorkerForDb(
  db: SupabaseClient,
  inputs: Omit<Dependencies, "context" | "rpc">,
) {
  return createDailyScriptWorker({
    ...inputs,
    context: (scope) => loadDailyScriptContext(db, scope),
    rpc: (name, args) => db.rpc(name, args),
  });
}
