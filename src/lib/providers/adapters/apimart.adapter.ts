/**
 * Адаптер APIMart (https://api.apimart.ai).
 * Документация: https://docs.apimart.ai
 *  - авторизация: Authorization: Bearer $APIMART_API_KEY;
 *  - фото:   POST /v1/images/generations -> { code: 200, data: [{ status: "submitted", task_id }] };
 *  - видео:  POST /v1/videos/generations -> { code: 200, data: [{ status: "submitted", task_id }] };
 *  - статус: GET  /v1/tasks/{task_id} -> { data: { status: pending|processing|completed|failed|cancelled,
 *            result: { images|videos: [{ url: string[] }] } } };
 *  - баланс: GET  /v1/user/balance -> { success, remain_balance, used_balance }.
 */
import { contentModel, effectiveImageSize, videoAspects, videoQualities } from "../../content-models";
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

const APIMART_BASE = "https://api.apimart.ai";

function apimartKey(env: Record<string, string | undefined> = process.env): string {
  return env["APIMART_API_KEY"]?.trim() ?? "";
}

function isDisabled(env: Record<string, string | undefined>): boolean {
  const flag = env["PROVIDER_APIMART_DISABLED"]?.trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  const list = env["DISABLED_PROVIDERS"]?.split(",").map((s) => s.trim().toLowerCase()) ?? [];
  return list.includes("apimart");
}

export function apimartErrorOf(code: number): { error: ProviderErrorCode; retryable: boolean } {
  if (code === 401 || code === 403) return { error: "auth", retryable: true };
  if (code === 402) return { error: "no_credits", retryable: true };
  if (code === 429) return { error: "busy", retryable: true };
  if (code === 404 || code >= 500) return { error: "provider", retryable: true };
  return { error: "provider", retryable: false };
}

function apimartErrorMessage(json: Record<string, unknown>, fallback: string): string {
  const err = json["error"];
  if (typeof err === "string") return err;
  if (err && typeof err === "object") return String((err as Record<string, unknown>)["message"] ?? fallback);
  return String(json["message"] ?? fallback);
}

export function buildApimartPayload(req: ProviderTaskRequest, offer: ProviderOffer): {
  path: string;
  body: Record<string, unknown>;
} {
  const model = contentModel(req.model);
  const p = req.params;
  const prompt = req.prompt.trim().slice(0, model.promptMaxChars);

  if (offer.unit === "image") {
    const rawSize = typeof p["size"] === "string" && p["size"] ? p["size"] : "1K";
    const body: Record<string, unknown> = {
      model: offer.providerModelId,
      prompt,
      size: req.aspect,
      resolution: effectiveImageSize(model, rawSize, req.aspect).toLowerCase(),
      n: 1,
    };
    if (req.refs.refs?.length) body["image_urls"] = req.refs.refs;
    return { path: "/v1/images/generations", body };
  }

  const d = model.duration ?? { min: 4, max: 15, def: 6 };
  const rawDur = typeof p["duration"] === "number" && Number.isFinite(p["duration"]) ? p["duration"] : d.def;
  const duration = Math.round(Math.min(d.max, Math.max(d.min, rawDur)));
  const aspects = videoAspects(model);
  const aspect_ratio = aspects.includes(req.aspect) ? req.aspect : aspects[0];
  const qualities = videoQualities(model);
  const rawQ = typeof p["quality"] === "string" && p["quality"] ? p["quality"] : "720p";
  const resolution = (qualities.includes(rawQ) ? rawQ : "720p").toUpperCase();
  const audioEnabled = p["sound"] !== false;

  const body: Record<string, unknown> = {
    model: offer.providerModelId,
    prompt: prepareVideoSpeechPrompt(prompt, { audioEnabled }),
    resolution,
    aspect_ratio,
    duration,
  };

  const firstFrame = req.refs.firstFrame?.[0];
  const lastFrame = req.refs.lastFrame?.[0];
  if (firstFrame) body["image_urls"] = [firstFrame];
  if (lastFrame) body["last_frame_url"] = lastFrame;
  if (!firstFrame && !lastFrame) {
    if (req.refs.imageRefs?.length) body["reference_image_urls"] = req.refs.imageRefs;
    if (req.refs.videoRefs?.length) body["video_urls"] = req.refs.videoRefs;
    if (req.refs.audioRefs?.length) body["audio_urls"] = req.refs.audioRefs;
  }

  return { path: "/v1/videos/generations", body };
}

function extractApimartTaskId(json: Record<string, unknown>): string {
  const data = json["data"];
  if (Array.isArray(data)) {
    for (const item of data) {
      if (item && typeof item === "object") {
        const id = (item as Record<string, unknown>)["task_id"];
        if (typeof id === "string" && id) return id;
      }
    }
  }
  if (data && typeof data === "object") {
    const id = (data as Record<string, unknown>)["task_id"] ?? (data as Record<string, unknown>)["id"];
    if (typeof id === "string" && id) return id;
  }
  return typeof json["task_id"] === "string" ? json["task_id"] : "";
}

function collectUrls(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    if (/^https:\/\//.test(value) && !out.includes(value)) out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) collectUrls(v, out);
    return;
  }
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    collectUrls(o["url"], out);
    collectUrls(o["urls"], out);
  }
}

export function extractApimartUrls(result: unknown): string[] {
  const out: string[] = [];
  if (!result || typeof result !== "object") return out;
  const r = result as Record<string, unknown>;
  collectUrls(r["videos"], out);
  collectUrls(r["images"], out);
  return out;
}

export const apimartAdapter: ProviderAdapter = {
  id: "apimart",

  isConfigured(env = process.env): boolean {
    if (isDisabled(env)) return false;
    return Boolean(apimartKey(env));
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
      return { ok: false, provider: "apimart", error: "not_configured", message: "APIMART_API_KEY is not configured", retryable: true };
    }
    const { path, body } = buildApimartPayload(req, offer);
    try {
      const res = await fetchImpl(`${APIMART_BASE}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apimartKey()}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const taskId = extractApimartTaskId(json);
      const code = typeof json["code"] === "number" ? json["code"] : res.status;
      if (res.ok && taskId && code < 400) {
        return { ok: true, provider: "apimart", taskId, storedTaskId: `apimart:${taskId}` };
      }
      const errCode =
        json["error"] && typeof json["error"] === "object" && typeof (json["error"] as Record<string, unknown>)["code"] === "number"
          ? ((json["error"] as Record<string, unknown>)["code"] as number)
          : res.ok
            ? code
            : res.status;
      const mapped = apimartErrorOf(errCode);
      return {
        ok: false,
        provider: "apimart",
        error: mapped.error,
        httpStatus: res.status,
        message: `${errCode} ${apimartErrorMessage(json, res.statusText)}`.trim().slice(0, 300),
        retryable: mapped.retryable,
      };
    } catch (e) {
      return {
        ok: false,
        provider: "apimart",
        error: "provider",
        message: e instanceof Error ? e.message.slice(0, 200) : "network",
        retryable: true,
      };
    }
  },

  async getTask(taskId: string, fetchImpl: FetchLike = fetch): Promise<ProviderTaskState> {
    const rawId = taskId.startsWith("apimart:") ? taskId.slice(8) : taskId;
    if (!rawId) return { state: "fail", message: "empty apimart task id" };
    try {
      const res = await fetchImpl(`${APIMART_BASE}/v1/tasks/${encodeURIComponent(rawId)}?language=en`, {
        method: "GET",
        headers: { Authorization: `Bearer ${apimartKey()}` },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 404) return { state: "fail", message: "404 task not found" };
      if (!res.ok) return { state: "pending" };
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const data = json["data"] && typeof json["data"] === "object" ? (json["data"] as Record<string, unknown>) : {};
      const st = String(data["status"] ?? "").toLowerCase();
      if (st === "completed" || st === "succeeded") {
        const urls = extractApimartUrls(data["result"]);
        return urls.length ? { state: "success", urls } : { state: "fail", message: "empty result" };
      }
      if (st === "failed" || st === "cancelled") {
        return { state: "fail", message: apimartErrorMessage(data, st).slice(0, 300) };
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
      const res = await fetchImpl(`${APIMART_BASE}/v1/user/balance`, {
        method: "GET",
        headers: { Authorization: `Bearer ${apimartKey()}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { available: false, checkedAt };
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const remain = typeof json["remain_balance"] === "number" && Number.isFinite(json["remain_balance"]) ? json["remain_balance"] : undefined;
      if (remain === undefined || json["success"] === false) return { available: false, checkedAt };
      return { available: true, rawCredits: remain, balanceUsd: remain, checkedAt };
    } catch {
      return { available: false, checkedAt };
    }
  },
};
