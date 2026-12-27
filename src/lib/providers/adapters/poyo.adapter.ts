/**
 * Адаптер PoYo AI (https://api.poyo.ai).
 * Документация: https://docs.poyo.ai/api-manual/overview
 *  - авторизация: Authorization: Bearer $POYO_API_KEY;
 *  - submit: POST https://api.poyo.ai/api/generate/submit { model, input } -> { code: 200, data: { task_id } };
 *  - статус: GET  https://api.poyo.ai/api/generate/status/{task_id}
 *            -> { data: { status: not_started|running|finished|failed, files: [{ file_url }], error_message } };
 *  - баланс: GET  https://api.poyo.ai/api/user/balance -> { code: 200, data: { credits_amount } }.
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

const POYO_BASE = "https://api.poyo.ai";

function poyoKey(env: Record<string, string | undefined> = process.env): string {
  return env["POYO_API_KEY"]?.trim() ?? "";
}

function isDisabled(env: Record<string, string | undefined>): boolean {
  const flag = env["PROVIDER_POYO_DISABLED"]?.trim().toLowerCase();
  if (flag === "true" || flag === "1") return true;
  const list = env["DISABLED_PROVIDERS"]?.split(",").map((s) => s.trim().toLowerCase()) ?? [];
  return list.includes("poyo");
}

export function poyoErrorOf(code: number): { error: ProviderErrorCode; retryable: boolean } {
  if (code === 401 || code === 403) return { error: "auth", retryable: true };
  if (code === 402) return { error: "no_credits", retryable: true };
  if (code === 429 || code === 408) return { error: "busy", retryable: true };
  if (code === 404 || code >= 500) return { error: "provider", retryable: true };
  return { error: "provider", retryable: false };
}

function poyoErrorMessage(json: Record<string, unknown>, fallback: string): string {
  const err = json["error"];
  if (typeof err === "string") return err;
  if (err && typeof err === "object") return String((err as Record<string, unknown>)["message"] ?? fallback);
  return String(json["message"] ?? fallback);
}

export function buildPoyoPayload(req: ProviderTaskRequest, offer: ProviderOffer): Record<string, unknown> {
  const model = contentModel(req.model);
  const p = req.params;
  const prompt = req.prompt.trim().slice(0, model.promptMaxChars);

  if (offer.unit === "image") {
    const rawSize = typeof p["size"] === "string" && p["size"] ? p["size"] : "1K";
    const input: Record<string, unknown> = {
      prompt,
      aspect_ratio: req.aspect,
      resolution: effectiveImageSize(model, rawSize, req.aspect),
    };
    if (req.refs.refs?.length) input["image_urls"] = req.refs.refs;
    return { model: offer.providerModelId, input };
  }

  if (model.group === "avatar") {
    const input: Record<string, unknown> = { prompt };
    if (req.refs.speaker?.[0]) input["image_url"] = req.refs.speaker[0];
    if (req.refs.speech?.[0]) input["audio_url"] = req.refs.speech[0];
    return { model: offer.providerModelId, input };
  }

  const d = model.duration ?? { min: 4, max: 15, def: 6 };
  const rawDur = typeof p["duration"] === "number" && Number.isFinite(p["duration"]) ? p["duration"] : d.def;
  const duration = Math.round(Math.min(d.max, Math.max(d.min, rawDur)));
  const aspects = videoAspects(model);
  const aspect_ratio = aspects.includes(req.aspect) ? req.aspect : aspects[0];
  const qualities = videoQualities(model);
  const rawQ = typeof p["quality"] === "string" && p["quality"] ? p["quality"] : "720p";
  const resolution = (qualities.includes(rawQ) ? rawQ : "720p").toLowerCase();
  const audioEnabled = p["sound"] !== false;

  const input: Record<string, unknown> = {
    prompt: prepareVideoSpeechPrompt(prompt, { audioEnabled }),
    resolution,
    aspect_ratio,
    duration,
    generate_audio: audioEnabled,
  };

  const firstFrame = req.refs.firstFrame?.[0];
  const lastFrame = req.refs.lastFrame?.[0];
  if (firstFrame || lastFrame) {
    if (firstFrame) input["image_urls"] = [firstFrame];
    if (lastFrame) input["last_frame_url"] = lastFrame;
  } else {
    if (req.refs.imageRefs?.length) input["reference_image_urls"] = req.refs.imageRefs;
    if (req.refs.videoRefs?.length) input["reference_video_urls"] = req.refs.videoRefs;
    if (req.refs.audioRefs?.length) input["reference_audio_urls"] = req.refs.audioRefs;
  }

  return { model: offer.providerModelId, input };
}

function extractPoyoUrls(files: unknown): string[] {
  if (!Array.isArray(files)) return [];
  const urls: string[] = [];
  for (const f of files) {
    const u = typeof f === "string" ? f : f && typeof f === "object" ? (f as Record<string, unknown>)["file_url"] : undefined;
    if (typeof u === "string" && /^https:\/\//.test(u) && !urls.includes(u)) urls.push(u);
  }
  return urls;
}

export const poyoAdapter: ProviderAdapter = {
  id: "poyo",

  isConfigured(env = process.env): boolean {
    if (isDisabled(env)) return false;
    return Boolean(poyoKey(env));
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
      return { ok: false, provider: "poyo", error: "not_configured", message: "POYO_API_KEY is not configured", retryable: true };
    }
    try {
      const res = await fetchImpl(`${POYO_BASE}/api/generate/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${poyoKey()}` },
        body: JSON.stringify(buildPoyoPayload(req, offer)),
        signal: AbortSignal.timeout(30_000),
      });
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const code = typeof json["code"] === "number" ? json["code"] : res.status;
      const data = json["data"] && typeof json["data"] === "object" ? (json["data"] as Record<string, unknown>) : {};
      const taskId = typeof data["task_id"] === "string" ? data["task_id"] : "";
      if (res.ok && code === 200 && taskId) {
        return { ok: true, provider: "poyo", taskId, storedTaskId: `poyo:${taskId}` };
      }
      const mapped = poyoErrorOf(res.ok ? code : res.status);
      return {
        ok: false,
        provider: "poyo",
        error: mapped.error,
        httpStatus: res.status,
        message: `${code} ${poyoErrorMessage(json, res.statusText)}`.trim().slice(0, 300),
        retryable: mapped.retryable,
      };
    } catch (e) {
      return {
        ok: false,
        provider: "poyo",
        error: "provider",
        message: e instanceof Error ? e.message.slice(0, 200) : "network",
        retryable: true,
      };
    }
  },

  async getTask(taskId: string, fetchImpl: FetchLike = fetch): Promise<ProviderTaskState> {
    const rawId = taskId.startsWith("poyo:") ? taskId.slice(5) : taskId;
    if (!rawId) return { state: "fail", message: "empty poyo task id" };
    try {
      const res = await fetchImpl(`${POYO_BASE}/api/generate/status/${encodeURIComponent(rawId)}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${poyoKey()}` },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 404) return { state: "fail", message: "404 task not found" };
      if (!res.ok) return { state: "pending" };
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const data = json["data"] && typeof json["data"] === "object" ? (json["data"] as Record<string, unknown>) : {};
      const st = String(data["status"] ?? "").toLowerCase();
      if (st === "finished" || st === "completed" || st === "success") {
        const urls = extractPoyoUrls(data["files"]);
        return urls.length ? { state: "success", urls } : { state: "fail", message: "empty result" };
      }
      if (st === "failed" || st === "cancelled") {
        return { state: "fail", message: String(data["error_message"] ?? st).slice(0, 300) };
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
      const res = await fetchImpl(`${POYO_BASE}/api/user/balance`, {
        method: "GET",
        headers: { Authorization: `Bearer ${poyoKey()}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { available: false, checkedAt };
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const data = json["data"] && typeof json["data"] === "object" ? (json["data"] as Record<string, unknown>) : {};
      const credits = typeof data["credits_amount"] === "number" && Number.isFinite(data["credits_amount"]) ? data["credits_amount"] : undefined;
      if (credits === undefined) return { available: false, checkedAt };
      // PoYo отдаёт баланс в своих кредитах; курс кредита в USD в документации не зафиксирован.
      // Нулевой баланс помечаем явно, чтобы роутер пропустил провайдера до отправки задачи.
      return { available: true, rawCredits: credits, ...(credits <= 0 ? { balanceUsd: 0 } : {}), checkedAt };
    } catch {
      return { available: false, checkedAt };
    }
  },
};
