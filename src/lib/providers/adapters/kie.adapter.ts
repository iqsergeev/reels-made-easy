/**
 * Адаптер Kie.ai: тонкая обёртка над существующим kie-client.server.ts без дублирования логики.
 */
import {
  KIE_MODEL_IDS,
  buildKieTask,
  createKieTask,
  getKieTask,
  type KieError,
} from "../../kie-client.server";
import type {
  FetchLike,
  ProviderAdapter,
  ProviderCreateResult,
  ProviderErrorCode,
  ProviderOffer,
  ProviderTaskRequest,
  ProviderTaskState,
} from "../types";

function isDisabled(env: Record<string, string | undefined>): boolean {
  const flag = env["PROVIDER_KIE_DISABLED"]?.trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  const list = env["DISABLED_PROVIDERS"]?.split(",").map((s) => s.trim().toLowerCase()) ?? [];
  return list.includes("kie");
}

function isRetryableKieError(err: KieError): boolean {
  return err === "busy" || err === "provider" || err === "no_credits" || err === "auth" || err === "not_configured";
}

export const kieAdapter: ProviderAdapter = {
  id: "kie",

  isConfigured(env = process.env): boolean {
    if (isDisabled(env)) return false;
    return Boolean(env["KIE_API_KEY"]?.trim());
  },

  supportsModel(modelId: string): boolean {
    return modelId in KIE_MODEL_IDS;
  },

  async createTask(
    req: ProviderTaskRequest,
    _offer: ProviderOffer,
    fetchImpl: FetchLike = fetch,
  ): Promise<ProviderCreateResult> {
    const built = buildKieTask(req);
    if (!built.ok) {
      return {
        ok: false,
        provider: "kie",
        error: built.error,
        message: built.error,
        retryable: built.error === "unavailable",
      };
    }

    const res = await createKieTask(built.body, fetchImpl);
    if (!res.ok) {
      return {
        ok: false,
        provider: "kie",
        error: res.error as ProviderErrorCode,
        message: res.message,
        retryable: isRetryableKieError(res.error),
      };
    }

    // Для обратной совместимости storedTaskId у kie хранится без префикса.
    return {
      ok: true,
      provider: "kie",
      taskId: res.taskId,
      storedTaskId: res.taskId,
    };
  },

  async getTask(taskId: string, fetchImpl: FetchLike = fetch): Promise<ProviderTaskState> {
    const rawId = taskId.startsWith("kie:") ? taskId.slice(4) : taskId;
    return getKieTask(rawId, fetchImpl);
  },
};
