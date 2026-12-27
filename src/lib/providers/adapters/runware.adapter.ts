/**
 * Адаптер Runware REST API (https://api.runware.ai/v1).
 * Документация: https://runware.ai/docs/models-api/authentication, https://runware.ai/docs/models-api/task-polling
 *  - все запросы POST на https://api.runware.ai/v1, тело - JSON-массив задач;
 *  - авторизация: Authorization: Bearer $RUNWARE_API_KEY;
 *  - фото:   [{ taskType: "imageInference", taskUUID, model, positivePrompt, width, height, ... }];
 *  - видео:  [{ taskType: "videoInference", taskUUID, model, positivePrompt, deliveryMethod: "async", ... }];
 *  - статус: [{ taskType: "getResponse", taskUUID }] -> data[].status processing|success|error, imageURL / videoURL;
 *  - баланс: [{ taskType: "accountManagement", operation: "getDetails" }] -> data[0].balance (USD).
 */
import { contentModel, effectiveImageSize, videoAspects } from "../../content-models";
import { prepareVideoSpeechPrompt } from "../../video-speech-prep";
import type {
  FetchLike,
  ProviderAdapter,
  ProviderBalance,
  ProviderCreateResult,
  ProviderErrorCode,
  ProviderOffer,
  ProviderTaskRequest,
  ProviderTaskState,
} from "../types";

const RUNWARE_URL = "https://api.runware.ai/v1";

function runwareKey(env: Record<string, string | undefined> = process.env): string {
  return env["RUNWARE_API_KEY"]?.trim() ?? "";
}

function isDisabled(env: Record<string, string | undefined>): boolean {
  const flag = env["PROVIDER_RUNWARE_DISABLED"]?.trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  const list = env["DISABLED_PROVIDERS"]?.split(",").map((s) => s.trim().toLowerCase()) ?? [];
  return list.includes("runware");
}

export function runwareErrorOf(status: number, code?: string): { error: ProviderErrorCode; retryable: boolean } {
  const c = (code ?? "").toLowerCase();
  if (status === 401 || status === 403 || c.includes("apikey") || c.includes("auth")) return { error: "auth", retryable: true };
  if (status === 402 || c.includes("credit") || c.includes("balance") || c.includes("payment")) return { error: "no_credits", retryable: true };
  if (status === 429 || c.includes("ratelimit")) return { error: "busy", retryable: true };
  if (status >= 500) return { error: "provider", retryable: true };
  return { error: "provider", retryable: false };
}

/** Размеры картинки по формату и разрешению (кратно 64, в пределах лимитов Runware). */
export function runwareImageSize(aspect: string, resolution: string): { width: number; height: number } {
  const base = resolution === "4K" ? 4096 : resolution === "2K" ? 2048 : 1024;
  const m = /^(\d+):(\d+)$/.exec(aspect);
  const w = m ? Number(m[1]) : 1;
  const h = m ? Number(m[2]) : 1;
  const round64 = (n: number) => Math.max(128, Math.round(n / 64) * 64);
  if (w >= h) return { width: base, height: round64((base * h) / w) };
  return { width: round64((base * w) / h), height: base };
}

export function buildRunwareTask(req: ProviderTaskRequest, offer: ProviderOffer, taskUUID: string): Record<string, unknown> {
  const model = contentModel(req.model);
  const p = req.params;
  const prompt = req.prompt.trim().slice(0, model.promptMaxChars);

  if (offer.unit === "image") {
    const rawSize = typeof p["size"] === "string" && p["size"] ? p["size"] : "1K";
    const { width, height } = runwareImageSize(req.aspect, effectiveImageSize(model, rawSize, req.aspect));
    const task: Record<string, unknown> = {
      taskType: "imageInference",
      taskUUID,
      model: offer.providerModelId,
      positivePrompt: prompt,
      width,
      height,
      numberResults: 1,
      outputType: "URL",
      deliveryMethod: "async",
    };
    if (req.refs.refs?.length) task["referenceImages"] = req.refs.refs;
    return task;
  }

  const d = model.duration ?? { min: 4, max: 15, def: 6 };
  const rawDur = typeof p["duration"] === "number" && Number.isFinite(p["duration"]) ? p["duration"] : d.def;
  const duration = Math.round(Math.min(d.max, Math.max(d.min, rawDur)));
  const aspects = videoAspects(model);
  const aspect = aspects.includes(req.aspect) ? req.aspect : aspects[0] ?? "9:16";
  const audioEnabled = p["sound"] !== false;

  const task: Record<string, unknown> = {
    taskType: "videoInference",
    taskUUID,
    model: offer.providerModelId,
    positivePrompt: prepareVideoSpeechPrompt(prompt, { audioEnabled }),
    duration,
    deliveryMethod: "async",
    outputType: "URL",
  };
  const { width, height } = runwareImageSize(aspect, "1K");
  task["width"] = width;
  task["height"] = height;

  const frames: Record<string, unknown>[] = [];
  if (req.refs.firstFrame?.[0]) frames.push({ inputImage: req.refs.firstFrame[0], frame: "first" });
  if (req.refs.lastFrame?.[0]) frames.push({ inputImage: req.refs.lastFrame[0], frame: "last" });
  if (frames.length) task["frameImages"] = frames;
  else if (req.refs.imageRefs?.length) task["referenceImages"] = req.refs.imageRefs;

  return task;
}

type RunwareEnvelope = {
  data?: unknown;
  errors?: unknown;
};

function firstError(json: RunwareEnvelope): { code?: string; message: string } | null {
  if (!Array.isArray(json.errors) || !json.errors.length) return null;
  const e = json.errors[0];
  if (!e || typeof e !== "object") return { message: String(e) };
  const o = e as Record<string, unknown>;
  return {
    ...(typeof o["code"] === "string" ? { code: o["code"] } : {}),
    message: String(o["message"] ?? "runware error"),
  };
}

async function runwarePost(
  tasks: Record<string, unknown>[],
  fetchImpl: FetchLike,
  timeoutMs = 30_000,
): Promise<{ status: number; json: RunwareEnvelope }> {
  const res = await fetchImpl(RUNWARE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${runwareKey()}` },
    body: JSON.stringify(tasks),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await res.json().catch(() => ({}))) as RunwareEnvelope;
  return { status: res.status, json };
}

export const runwareAdapter: ProviderAdapter = {
  id: "runware",

  isConfigured(env = process.env): boolean {
    if (isDisabled(env)) return false;
    return Boolean(runwareKey(env));
  },

  supportsModel(modelId: string): boolean {
    return modelId !== "kling-avatar";
  },

  async createTask(
    req: ProviderTaskRequest,
    offer: ProviderOffer,
    fetchImpl: FetchLike = fetch,
  ): Promise<ProviderCreateResult> {
    if (!this.isConfigured()) {
      return { ok: false, provider: "runware", error: "not_configured", message: "RUNWARE_API_KEY is not configured", retryable: true };
    }
    const taskUUID = crypto.randomUUID();
    try {
      const { status, json } = await runwarePost([buildRunwareTask(req, offer, taskUUID)], fetchImpl);
      const err = firstError(json);
      const rows = Array.isArray(json.data) ? (json.data as Record<string, unknown>[]) : [];
      const accepted = rows.some((r) => r && typeof r === "object" && r["taskUUID"] === taskUUID);
      if (status >= 200 && status < 300 && !err && accepted) {
        return { ok: true, provider: "runware", taskId: taskUUID, storedTaskId: `runware:${taskUUID}` };
      }
      const mapped = runwareErrorOf(status, err?.code);
      return {
        ok: false,
        provider: "runware",
        error: mapped.error,
        httpStatus: status,
        message: `${status} ${err?.code ?? ""} ${err?.message ?? (accepted ? "" : "task not accepted")}`.trim().slice(0, 300),
        retryable: mapped.retryable,
      };
    } catch (e) {
      return {
        ok: false,
        provider: "runware",
        error: "provider",
        message: e instanceof Error ? e.message.slice(0, 200) : "network",
        retryable: true,
      };
    }
  },

  async getTask(taskId: string, fetchImpl: FetchLike = fetch): Promise<ProviderTaskState> {
    const rawId = taskId.startsWith("runware:") ? taskId.slice(8) : taskId;
    if (!rawId) return { state: "fail", message: "empty runware task id" };
    try {
      const { status, json } = await runwarePost([{ taskType: "getResponse", taskUUID: rawId }], fetchImpl);
      const rows = Array.isArray(json.data) ? (json.data as Record<string, unknown>[]) : [];
      const urls: string[] = [];
      let sawError = false;
      let errorMessage = "";
      for (const r of rows) {
        if (!r || typeof r !== "object") continue;
        const st = String(r["status"] ?? "").toLowerCase();
        if (st === "error") {
          sawError = true;
          errorMessage = String(r["message"] ?? r["error"] ?? "error");
        }
        for (const k of ["videoURL", "imageURL"]) {
          const u = r[k];
          if (typeof u === "string" && /^https:\/\//.test(u) && !urls.includes(u)) urls.push(u);
        }
      }
      if (urls.length) return { state: "success", urls };
      const err = firstError(json);
      if (sawError) return { state: "fail", message: errorMessage.slice(0, 300) };
      if (err && status >= 400 && status < 500 && status !== 429) {
        return { state: "fail", message: `${err.code ?? status} ${err.message}`.trim().slice(0, 300) };
      }
      return { state: "pending" };
    } catch {
      return { state: "pending" };
    }
  },

  async getBalance(fetchImpl: FetchLike = fetch): Promise<ProviderBalance> {
    const checkedAt = new Date().toISOString();
    if (!this.isConfigured()) return { available: false, checkedAt };
    try {
      const { status, json } = await runwarePost(
        [{ taskType: "accountManagement", taskUUID: crypto.randomUUID(), operation: "getDetails" }],
        fetchImpl,
        15_000,
      );
      if (status < 200 || status >= 300) return { available: false, checkedAt };
      const rows = Array.isArray(json.data) ? (json.data as Record<string, unknown>[]) : [];
      const bal = rows.find((r) => r && typeof r["balance"] === "number")?.["balance"];
      if (typeof bal !== "number" || !Number.isFinite(bal)) return { available: false, checkedAt };
      return { available: true, balanceUsd: bal, rawCredits: bal, checkedAt };
    } catch {
      return { available: false, checkedAt };
    }
  },
};
