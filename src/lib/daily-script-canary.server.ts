import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createDailyScriptWorker, dailyScriptTickFailure } from "./daily-script-worker.server";
import { loadDailyScriptContext } from "./daily-script-context.server";
import type { DailyModelRequest } from "./daily-script-model.server";
import {
  DAILY_CANARY_INPUT_CONTEXT_MAX,
  DAILY_CANARY_MODEL,
  DAILY_CANARY_OUTPUT_MAX,
} from "./daily-script-canary-policy";

const envSecret = /^[A-Za-z0-9_-]{32,160}$/u;
const xaiKeyPattern = /^xai-[A-Za-z0-9_-]{28,156}$/u;
const uuid = z.string().uuid();
const xaiResult = z.object({
  model: z.literal(DAILY_CANARY_MODEL),
  choices: z.tuple([
    z.object({
      finish_reason: z.literal("stop"),
      message: z.object({ content: z.string().min(1).max(16_384) }),
    }),
  ]),
  usage: z.object({
    prompt_tokens: z.number().int().min(1).max(DAILY_CANARY_INPUT_CONTEXT_MAX),
    completion_tokens: z.number().int().min(1).max(DAILY_CANARY_OUTPUT_MAX),
  }),
});
const encoder = new TextEncoder();
const xaiUrl = "https://api.x.ai/v1/chat/completions";

/** Build-time client flags are separate; credentials never become browser state. */
function config(env: Record<string, string | undefined>) {
  const token = env["XREELS_DAILY_SCHEDULER_TOKEN"];
  const key = env["XREELS_DAILY_XAI_KEY"];
  // No fallback to ordinary chat credentials/proxy or a different provider.
  if (
    env["XREELS_DAILY_SCRIPTS"] !== "true" ||
    env["XREELS_DAILY_SCRIPTS_SCHEDULER_ENABLED"] !== "true" ||
    !token ||
    !key ||
    !envSecret.test(token) ||
    !xaiKeyPattern.test(key) ||
    key === token
  )
    return null;
  return { token, key };
}

async function smallJson(response: Response): Promise<unknown> {
  const maxBytes = 65_536;
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("daily canary provider unavailable");
  }
  const reader = response.body.getReader();
  const dec = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) return JSON.parse(json + dec.decode()) as unknown;
      bytes += part.value.byteLength;
      if (bytes > maxBytes) throw new Error("daily canary provider response too large");
      json += dec.decode(part.value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Fixed existing provider+model, text-only; one HTTPS call, zero retries or redirects. */
export async function dispatchDailyCanaryXai(
  request: DailyModelRequest,
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const maxTokens = request.maxOutputTokens ?? 0;
  if (
    request.call.model !== DAILY_CANARY_MODEL ||
    request.kind !== "daily-scripts" ||
    request.images?.length ||
    ![750, 1250, 1750].includes(maxTokens) ||
    !request.json ||
    request.json.name !== "daily_scripts" ||
    encoder.encode(request.instructions + request.input).byteLength > 16_384
  )
    throw new Error("daily canary invalid model request");
  const response = await fetcher(xaiUrl, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    redirect: "error",
    cache: "no-store",
    signal: request.signal
      ? AbortSignal.any([request.signal, AbortSignal.timeout(40_000)])
      : AbortSignal.timeout(40_000),
    body: JSON.stringify({
      model: DAILY_CANARY_MODEL,
      stream: false,
      n: 1,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: request.instructions },
        { role: "user", content: request.input },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: request.json.name, strict: true, schema: request.json.schema },
      },
    }),
  });
  const result = xaiResult.safeParse(await smallJson(response));
  if (!result.success || result.data.usage.completion_tokens > maxTokens)
    throw new Error("daily canary invalid provider result");
  return result.data.choices[0].message.content;
}

type Deps = { db: () => Promise<SupabaseClient>; fetcher?: typeof fetch };
const productionDeps: Deps = {
  db: async () =>
    (await import("@/integrations/supabase/client.server"))
      .supabaseAdmin as unknown as SupabaseClient,
};

async function admitted(db: SupabaseClient, userId: string): Promise<boolean> {
  try {
    const { data, error } = await db.rpc("get_daily_script_canary_access", { p_user_id: userId });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** This canary admission is independent of payment and does not grant subscriptions. */
export async function dailyScriptCanaryGate(
  userId: string,
  env: Record<string, string | undefined> = process.env,
  deps: Deps = productionDeps,
): Promise<"not_configured" | null> {
  if (!config(env) || !uuid.safeParse(userId).success) return "not_configured";
  try {
    return (await admitted(await deps.db(), userId)) ? null : "not_configured";
  } catch {
    return "not_configured";
  }
}

export function createDailyScriptCanaryHandler(
  env: Record<string, string | undefined> = process.env,
  deps: Deps = productionDeps,
) {
  function unavailable(state: "disabled" | "unavailable") {
    return Response.json({ state }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return async (request: Request): Promise<Response> => {
    const enabled = config(env);
    if (!enabled) return unavailable("disabled");
    const rejection = dailyScriptTickFailure(request, enabled.token);
    if (rejection) return rejection;
    try {
      const db = await deps.db();
      return await createDailyScriptWorker({
        enabled: true,
        schedulerToken: enabled.token,
        provider: {
          mode: "metered-xai",
          model: { surface: "responses", model: DAILY_CANARY_MODEL },
          dispatch: (plan) => dispatchDailyCanaryXai(plan, enabled.key, deps.fetcher),
        },
        authorize: async ({ scope }) => ((await admitted(db, scope.userId)) ? "allowed" : "denied"),
        context: (scope) => loadDailyScriptContext(db, scope),
        rpc: (name, args) =>
          db.rpc(
            name === "claim_daily_script_jobs"
              ? "claim_daily_script_canary_jobs"
              : name === "begin_daily_script_job"
                ? "reserve_daily_script_canary_job"
                : name === "finish_daily_script_job"
                  ? "finish_daily_script_canary_job"
                  : name,
            args,
          ),
      })(request);
    } catch {
      return unavailable("unavailable");
    }
  };
}
