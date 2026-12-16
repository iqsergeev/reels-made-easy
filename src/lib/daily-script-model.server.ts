import type { SupabaseClient } from "@supabase/supabase-js";
import type { callAiModelText } from "./ai-model-call.server";
import type { GatewayCall } from "./ai-models";
import type { AuthorScope } from "./author-context";
import { runDailyScripts } from "./daily-scripts.server";

const response = {
  name: "daily_scripts",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["scripts"],
    properties: {
      scripts: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "hook", "beats"],
          properties: {
            title: { type: "string" },
            hook: { type: "string" },
            beats: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
  },
};

export type DailyModelRequest = Parameters<typeof callAiModelText>[0];
export function buildDailyModelRequest(
  call: GatewayCall,
  scope: AuthorScope,
  prompt: { instructions: string; input: string },
  count: number,
): DailyModelRequest {
  return {
    ...prompt,
    call,
    userId: scope.userId,
    kind: "daily-scripts",
    json: response,
    maxOutputTokens: 500 * count + 250,
    signal: AbortSignal.timeout(90_000),
  };
}

/**
 * Ручной вызов из доверенного воркера. Клиенту не экспортирован, вызов модели по умолчанию отсутствует.
 * В рабочей интеграции dispatch должен проверить резерв по ключу, выполнить callAiModelText(request)
 * под учётом использования и согласовать результат со списанием. Ключ в запрос модели не попадает.
 */
export async function runDailyScriptsWithModel(
  db: SupabaseClient,
  scope: AuthorScope,
  deps: {
    call: GatewayCall;
    authorize: (scope: AuthorScope, count: number) => Promise<boolean>;
    dispatch: (request: DailyModelRequest, batchKey: string) => Promise<string>;
  },
) {
  return runDailyScripts(db, scope, {
    authorize: deps.authorize,
    generate: async ({ instructions, input }, key) => {
      const count = JSON.parse(input).angles.length;
      const text = await deps.dispatch(
        buildDailyModelRequest(deps.call, scope, { instructions, input }, count),
        key,
      );
      if (!text || text.length > 65536) return null;
      return JSON.parse(text) as unknown;
    },
  });
}
