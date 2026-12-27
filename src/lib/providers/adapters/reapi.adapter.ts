/**
 * Адаптер reAPI (https://api.reapi.ai).
 * Документация: https://reapi.ai/docs
 *  - авторизация: Authorization: Bearer $REAPI_API_KEY;
 *  - фото:   POST https://api.reapi.ai/v1/images/generations -> { id };
 *  - видео:  POST https://api.reapi.ai/v1/videos/generations -> { id };
 *  - статус: GET  https://api.reapi.ai/v1/tasks/{id} -> { status, output: { image_urls | video_urls }, error };
 *  - баланс: GET  https://api.reapi.ai/api/v1/balance -> { balance } (1 credit = $0.001).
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

const REAPI_BASE = "https://api.reapi.ai";
const REAPI_USD_PER_CREDIT = 0.001;

function reapiKey(env: Record<string, string | undefined> = process.env): string {
  return env["REAPI_API_KEY"]?.trim() ?? "";
}

function isDisabled(env: Record<string, string | undefined>): boolean {
  const flag = env["PROVIDER_REAPI_DISABLED"]?.trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  const list = env["DISABLED_PROVIDERS"]?.split(",").map((s) => s.trim().toLowerCase()) ?? [];
  return list.includes("reapi");
}

function reapiErrorOf(
  status: number,
  apiCode?: number,
): { error: ProviderErrorCode; retryable: boolean } {
  // reAPI 5-digit error codes: 1xxxx auth, 2xxxx validation, 3xxxx billing, 5xxxx rate limit
  if (status === 401 || status === 403 || (apiCode !== undefined && apiCode >= 10000 && apiCode < 20000)) {
    return { error: "auth", retryable: true };
  }
  if (status === 402 || (apiCode !== undefined && apiCode >= 30000 && apiCode < 40000)) {
    return { error: "no_credits", retryable: true };
  }
  if (status === 429 || status === 503 || (apiCode !== undefined && apiCode >= 50000 && apiCode < 60000)) {
    return { error: "busy", retryable: true };
  }
  if (status === 404 || status >= 500) {
    return { error: "provider", retryable: true };
  }
  return { error: "provider", retryable: false };
}

export function buildReapiPayload(req: ProviderTaskRequest, offer: ProviderOffer): {
  path: string;
  body: Record<string, unknown>;
} {
  const model = contentModel(req.model);
  const p = req.params;
  const prompt = req.prompt.trim().slice(0, model.promptMaxChars);

  if (offer.unit === "image") {
    const rawSize = typeof p["size"] === "string" && p["size"] ? p["size"] : "1K";
    const resolution = effectiveImageSize(model, rawSize, req.aspect);
    const body: Record<string, unknown> = {
      model: offer.providerModelId,
      prompt,
      aspect_ratio: req.aspect,
      resolution,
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
  const resolution = qualities.includes(rawQ) ? rawQ : "720p";
  const audioEnabled = p["sound"] !== false;

  const body: Record<string, unknown> = {
    model: offer.providerModelId,
    prompt: prepareVideoSpeechPrompt(prompt, { audioEnabled }),
    aspect_ratio,
    duration,
    resolution,
    audio: audioEnabled,
  };

  if (req.refs.firstFrame?.[0]) body["first_frame_url"] = req.refs.firstFrame[0];
  if (req.refs.lastFrame?.[0]) body["last_frame_url"] = req.refs.lastFrame[0];
  if (!req.refs.firstFrame?.[0] && req.refs.imageRefs?.length) {
    body["reference_image_urls"] = req.refs.imageRefs;
  }
  if (!req.refs.firstFrame?.[0] && req.refs.videoRefs?.length) {
    body["reference_video_urls"] = req.refs.videoRefs;
  }
  if (!req.refs.firstFrame?.[0] && req.refs.audioRefs?.length) {
    body["reference_audio_urls"] = req.refs.audioRefs;
  }

  return { path: "/v1/videos/generations", body };
}

function extractReapiUrls(output: unknown): string[] {
  if (!output || typeof output !== "object") return [];
  const o = output as Record<string, unknown>;
  const candidates = [o["image_urls"], o["video_urls"], o["urls"]];
  const urls: string[] = [];
  for (const list of candidates) {
    if (Array.isArray(list)) {
      for (const u of list) {
        if (typeof u === "string" && /^https:\/\//.test(u) && !urls.includes(u)) urls.push(u);
      }
    }
  }
  return urls;
}

export const reapiAdapter: ProviderAdapter = {
  id: "reapi",

  isConfigured(env = process.env): boolean {
    if (isDisabled(env)) return false;
    return Boolean(reapiKey(env));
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
      return {
        ok: false,
        provider: "reapi",
        error: "not_configured",
        message: "REAPI_API_KEY is not configured",
        retryable: true,
      };
    }

    const { path, body } = buildReapiPayload(req, offer);

    try {
      const res = await fetchImpl(`${REAPI_BASE}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${reapiKey()}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });

      let json: Record<string, unknown> = {};
      try {
        json = (await res.json()) as Record<string, unknown>;
      } catch {
        json = {};
      }

      const id = typeof json["id"] === "string" ? json["id"] : "";
      if (res.ok && id) {
        return {
          ok: true,
          provider: "reapi",
          taskId: id,
          storedTaskId: `reapi:${id}`,
        };
      }

      const apiCode =
        typeof json["code"] === "number"
          ? json["code"]
          : typeof (json["error"] as { code?: unknown } | undefined)?.code === "number"
            ? ((json["error"] as { code: number }).code)
            : undefined;
      const mapped = reapiErrorOf(res.status, apiCode);
      const errObj = json["error"];
      const errMsg =
        typeof errObj === "string"
          ? errObj
          : errObj && typeof errObj === "object"
            ? String((errObj as Record<string, unknown>)["message"] ?? "")
            : String(json["message"] ?? res.statusText ?? "");

      return {
        ok: false,
        provider: "reapi",
        error: mapped.error,
        httpStatus: res.status,
        message: `${res.status} ${errMsg}`.trim().slice(0, 300),
        retryable: mapped.retryable,
      };
    } catch (e) {
      return {
        ok: false,
        provider: "reapi",
        error: "provider",
        message: e instanceof Error ? e.message.slice(0, 200) : "network",
        retryable: true,
      };
    }
  },

  async getTask(taskId: string, fetchImpl: FetchLike = fetch): Promise<ProviderTaskState> {
    const rawId = taskId.startsWith("reapi:") ? taskId.slice(6) : taskId;
    if (!rawId) return { state: "fail", message: "empty reapi task id" };

    try {
      const res = await fetchImpl(`${REAPI_BASE}/v1/tasks/${encodeURIComponent(rawId)}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${reapiKey()}` },
        signal: AbortSignal.timeout(30_000),
      });

      if (res.status === 404 || res.status === 422) {
        return { state: "fail", message: `${res.status} task not found` };
      }
      if (!res.ok) return { state: "pending" };

      const json = (await res.json().catch(() => ({}))) as {
        status?: string;
        output?: unknown;
        error?: unknown;
      };

      const st = (json.status ?? "").toLowerCase();
      if (st === "completed" || st === "succeeded") {
        const urls = extractReapiUrls(json.output);
        return urls.length ? { state: "success", urls } : { state: "fail", message: "empty result" };
      }
      if (st === "failed" || st === "cancelled") {
        const msg =
          typeof json.error === "string"
            ? json.error
            : json.error && typeof json.error === "object"
              ? String((json.error as Record<string, unknown>)["message"] ?? "failed")
              : "failed";
        return { state: "fail", message: msg.slice(0, 300) };
      }
      return { state: "pending" };
    } catch {
      return { state: "pending" };
    }
  },

  async getBalance(fetchImpl: FetchLike = fetch): Promise<ProviderBalance> {
    const checkedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return { available: false, checkedAt };
    }
    try {
      const res = await fetchImpl(`${REAPI_BASE}/api/v1/balance`, {
        method: "GET",
        headers: { Authorization: `Bearer ${reapiKey()}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { available: false, checkedAt };
      const json = (await res.json().catch(() => ({}))) as { balance?: unknown };
      const rawCredits = typeof json.balance === "number" && Number.isFinite(json.balance) ? json.balance : undefined;
      if (rawCredits === undefined) return { available: false, checkedAt };
      return {
        available: true,
        rawCredits,
        balanceUsd: Math.round(rawCredits * REAPI_USD_PER_CREDIT * 10000) / 10000,
        checkedAt,
      };
    } catch {
      return { available: false, checkedAt };
    }
  },
};
