/**
 * Адаптер fal.ai Queue API (https://queue.fal.run).
 * Документация: https://docs.fal.ai/model-apis/model-endpoints/queue
 *  - авторизация: Authorization: Key $FAL_KEY (ключ только из process.env);
 *  - submit: POST https://queue.fal.run/<providerModelId> -> { request_id, status_url, response_url };
 *  - status: GET https://queue.fal.run/<owner>/<app>/requests/<request_id>/status;
 *  - result: GET https://queue.fal.run/<owner>/<app>/requests/<request_id>.
 */
import { contentModel, effectiveImageSize, videoAspects, videoQualities } from "../../content-models";
import { prepareVideoSpeechPrompt } from "../../video-speech-prep";
import type {
  FetchLike,
  ProviderAdapter,
  ProviderCreateResult,
  ProviderErrorCode,
  ProviderOffer,
  ProviderTaskRequest,
  ProviderTaskState,
} from "../types";

const FAL_QUEUE_BASE = "https://queue.fal.run";

function falKey(env: Record<string, string | undefined> = process.env): string {
  return env["FAL_KEY"]?.trim() ?? "";
}

function isDisabled(env: Record<string, string | undefined>): boolean {
  const flag = env["PROVIDER_FAL_DISABLED"]?.trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  const list = env["DISABLED_PROVIDERS"]?.split(",").map((s) => s.trim().toLowerCase()) ?? [];
  return list.includes("fal");
}

function falErrorOf(status: number): { error: ProviderErrorCode; retryable: boolean } {
  if (status === 401 || status === 403) return { error: "auth", retryable: true };
  if (status === 402) return { error: "no_credits", retryable: true };
  if (status === 429 || status === 503) return { error: "busy", retryable: true };
  if (status === 404 || status >= 500) return { error: "provider", retryable: true };
  return { error: "provider", retryable: false };
}

/**
 * По правилам fal Queue API URL статуса и результата используют только <owner>/<app>
 * (первые два сегмента пути), иначе сервер возвращает 405.
 */
export function extractFalBaseAppPath(modelOrStatusUrl: string): string {
  const trimmed = modelOrStatusUrl.trim();
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    try {
      const u = new URL(trimmed);
      const idx = u.pathname.indexOf("/requests/");
      if (idx > 1) return u.pathname.slice(1, idx);
    } catch {
      // fall through
    }
  }
  const parts = trimmed.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean);
  return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : trimmed;
}

export function formatFalStoredTaskId(baseAppPath: string, requestId: string): string {
  return `fal:${baseAppPath}:${requestId}`;
}

export function parseFalStoredTaskId(
  storedTaskId: string,
): { baseAppPath: string; requestId: string } | null {
  const body = storedTaskId.startsWith("fal:") ? storedTaskId.slice(4) : storedTaskId;
  const sep = body.lastIndexOf(":");
  if (sep <= 0 || sep >= body.length - 1) return null;
  const baseAppPath = body.slice(0, sep);
  const requestId = body.slice(sep + 1);
  if (!baseAppPath || !requestId) return null;
  return { baseAppPath, requestId };
}

export function buildFalInput(req: ProviderTaskRequest, offer: ProviderOffer): Record<string, unknown> {
  const model = contentModel(req.model);
  const p = req.params;
  const prompt = req.prompt.trim().slice(0, model.promptMaxChars);

  if (offer.unit === "image") {
    const rawSize = typeof p["size"] === "string" && p["size"] ? p["size"] : "1K";
    const resolution = effectiveImageSize(model, rawSize, req.aspect);
    const input: Record<string, unknown> = {
      prompt,
      aspect_ratio: req.aspect,
      resolution,
      num_images: 1,
    };
    const refs = req.refs.refs ?? [];
    if (refs.length === 1) input["image_url"] = refs[0];
    if (refs.length > 0) input["image_urls"] = refs;
    return input;
  }

  if (model.group === "avatar") {
    const input: Record<string, unknown> = { prompt };
    if (req.refs.speaker?.[0]) input["image_url"] = req.refs.speaker[0];
    if (req.refs.speech?.[0]) input["audio_url"] = req.refs.speech[0];
    return input;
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

  const input: Record<string, unknown> = {
    prompt: prepareVideoSpeechPrompt(prompt, { audioEnabled }),
    aspect_ratio,
    duration,
    resolution,
    generate_audio: audioEnabled,
  };

  if (req.refs.firstFrame?.[0]) input["image_url"] = req.refs.firstFrame[0];
  if (req.refs.lastFrame?.[0]) input["end_image_url"] = req.refs.lastFrame[0];
  if (!req.refs.firstFrame?.[0] && req.refs.imageRefs?.length) {
    input["reference_image_urls"] = req.refs.imageRefs;
  }
  if (!req.refs.firstFrame?.[0] && req.refs.videoRefs?.length) {
    input["reference_video_urls"] = req.refs.videoRefs;
  }
  if (!req.refs.firstFrame?.[0] && req.refs.audioRefs?.length) {
    input["reference_audio_urls"] = req.refs.audioRefs;
  }

  return input;
}

function extractHttpsUrls(payload: unknown): string[] {
  const urls: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && /^https:\/\//.test(v) && !urls.includes(v)) urls.push(v);
  };
  if (!payload || typeof payload !== "object") return urls;
  const obj = payload as Record<string, unknown>;
  if (Array.isArray(obj["images"])) {
    for (const item of obj["images"]) {
      if (typeof item === "string") push(item);
      else if (item && typeof item === "object") push((item as Record<string, unknown>)["url"]);
    }
  }
  if (Array.isArray(obj["videos"])) {
    for (const item of obj["videos"]) {
      if (typeof item === "string") push(item);
      else if (item && typeof item === "object") push((item as Record<string, unknown>)["url"]);
    }
  }
  if (obj["video"] && typeof obj["video"] === "object") {
    push((obj["video"] as Record<string, unknown>)["url"]);
  }
  if (obj["image"] && typeof obj["image"] === "object") {
    push((obj["image"] as Record<string, unknown>)["url"]);
  }
  if (obj["output"] && typeof obj["output"] === "object") {
    push((obj["output"] as Record<string, unknown>)["url"]);
  }
  push(obj["url"]);
  return urls;
}

export const falAdapter: ProviderAdapter = {
  id: "fal",

  isConfigured(env = process.env): boolean {
    if (isDisabled(env)) return false;
    return Boolean(falKey(env));
  },

  supportsModel(modelId: string): boolean {
    return Boolean(modelId);
  },

  async createTask(
    req: ProviderTaskRequest,
    offer: ProviderOffer,
    fetchImpl: FetchLike = fetch,
  ): Promise<ProviderCreateResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: "fal",
        error: "not_configured",
        message: "FAL_KEY is not configured",
        retryable: true,
      };
    }

    const endpoint = offer.providerModelId.replace(/^\/+/, "");
    const payload = buildFalInput(req, offer);

    try {
      const res = await fetchImpl(`${FAL_QUEUE_BASE}/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Key ${falKey()}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30_000),
      });

      let json: Record<string, unknown> = {};
      try {
        json = (await res.json()) as Record<string, unknown>;
      } catch {
        json = {};
      }

      const requestId = typeof json["request_id"] === "string" ? json["request_id"] : "";
      if (res.ok && requestId) {
        const statusUrl = typeof json["status_url"] === "string" ? json["status_url"] : "";
        const baseAppPath = extractFalBaseAppPath(statusUrl || endpoint);
        return {
          ok: true,
          provider: "fal",
          taskId: requestId,
          storedTaskId: formatFalStoredTaskId(baseAppPath, requestId),
          meta: { baseAppPath },
        };
      }

      const mapped = falErrorOf(res.status);
      const detail = String(json["detail"] ?? json["message"] ?? json["error"] ?? res.statusText ?? "").slice(0, 300);
      return {
        ok: false,
        provider: "fal",
        error: mapped.error,
        httpStatus: res.status,
        message: `${res.status} ${detail}`.trim(),
        retryable: mapped.retryable,
      };
    } catch (e) {
      return {
        ok: false,
        provider: "fal",
        error: "provider",
        message: e instanceof Error ? e.message.slice(0, 200) : "network",
        retryable: true,
      };
    }
  },

  async getTask(taskId: string, fetchImpl: FetchLike = fetch): Promise<ProviderTaskState> {
    const parsed = parseFalStoredTaskId(taskId);
    if (!parsed) return { state: "fail", message: "invalid fal task id" };

    const headers = { Authorization: `Key ${falKey()}` };
    const statusUrl = `${FAL_QUEUE_BASE}/${parsed.baseAppPath}/requests/${encodeURIComponent(parsed.requestId)}/status`;

    try {
      const statusRes = await fetchImpl(statusUrl, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(30_000),
      });

      if (statusRes.status === 404 || statusRes.status === 422) {
        return { state: "fail", message: `${statusRes.status} not found` };
      }
      if (!statusRes.ok) return { state: "pending" };

      const statusJson = (await statusRes.json().catch(() => ({}))) as {
        status?: string;
        error?: string;
        response_url?: string;
      };

      const st = (statusJson.status ?? "").toUpperCase();
      if (st === "IN_QUEUE" || st === "IN_PROGRESS") {
        return { state: "pending" };
      }
      if (st === "FAILED" || st === "CANCELLED") {
        return { state: "fail", message: String(statusJson.error ?? st).slice(0, 300) };
      }
      if (st !== "COMPLETED") {
        return { state: "pending" };
      }

      const resultUrl =
        typeof statusJson.response_url === "string" && statusJson.response_url.startsWith("https://queue.fal.run/")
          ? statusJson.response_url
          : `${FAL_QUEUE_BASE}/${parsed.baseAppPath}/requests/${encodeURIComponent(parsed.requestId)}`;

      const resultRes = await fetchImpl(resultUrl, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(30_000),
      });
      if (!resultRes.ok) {
        if (resultRes.status === 404 || resultRes.status === 422) {
          return { state: "fail", message: `result ${resultRes.status}` };
        }
        return { state: "pending" };
      }
      const resultJson = (await resultRes.json().catch(() => ({}))) as unknown;
      const urls = extractHttpsUrls(resultJson);
      return urls.length ? { state: "success", urls } : { state: "fail", message: "empty result" };
    } catch {
      return { state: "pending" };
    }
  },
};
