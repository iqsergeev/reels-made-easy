/**
 * Клиент генерации «Моего контента» (1.400): внешний API генерации картинок, видео и аватаров.
 *  - ключ только из переменной окружения сервера KIE_API_KEY, в коде, логах и ответах его нет;
 *  - задача создаётся здесь, статус опрашивает content-generation.server.ts,
 *    готовый файл сразу копируется в своё хранилище (у провайдера файлы живут 14 дней);
 *  - списания кредитов нет: цена в интерфейсе - только оценка.
 */
import { prepareVideoSpeechPrompt } from "./video-speech-prep";
import { contentModel, maxSlotItems, videoAspects, videoQualities } from "./content-models";

/** Главный выключатель. false - генерация как раньше: строка «в очереди», сеть не трогаем. */
export const CONTENT_GENERATION_LIVE = true;

const KIE_BASE = "https://api.kie.ai";

export function isKieConfigured(): boolean {
  return Boolean(process.env["KIE_API_KEY"]?.trim());
}

function kieKey(): string {
  return process.env["KIE_API_KEY"]?.trim() ?? "";
}

/** Ссылки на референсы уже подписаны сервером (публичные https), по слотам панели. */
export type KieRefs = Partial<Record<"refs" | "firstFrame" | "lastFrame" | "imageRefs" | "videoRefs" | "audioRefs" | "speaker" | "speech", string[]>>;

export type KieBuildInput = {
  model: string;
  prompt: string;
  aspect: string;
  params: Record<string, unknown>;
  refs: KieRefs;
};

export type KieTaskBody = { model: string; input: Record<string, unknown> };

/** Id моделей у провайдера. Нет в списке - модель недоступна (в каталоге она «Подключим позже»). */
export const KIE_MODEL_IDS: Record<string, string> = {
  "nano-banana-2-lite": "nano-banana-2-lite",
  "nano-banana-2": "nano-banana-2",
  "nano-banana-pro": "nano-banana-pro",
  "gpt-image-2": "gpt-image-2-text-to-image",
  "muse-image-2": "muse/image-2-0",
  "seedance-2-mini": "bytedance/seedance-2-mini",
  "seedance-2-fast": "bytedance/seedance-2-fast",
  "seedance-2-pro": "bytedance/seedance-2",
  "seedance-2-5": "bytedance/seedance-2-5",
  "google-omni-flash": "google/gemini-omni-flash-1-2",
  "happywan": "happywan/video",
  "happywan-prime": "happywan/video-prime",
  "muse-video-2": "muse/video-2-0",
  "seedance-2-6": "bytedance/seedance-2-6",
  "kling-avatar": "kling/ai-avatar-standard",
};

const str = (v: unknown, d: string) => (typeof v === "string" && v ? v : d);
const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const first = (a: string[] | undefined) => (a && a.length ? a[0] : undefined);

const hasAudioRefTag = (text: string) => /@?Audio\s*1\b/i.test(text);
const withAudioRefHint = (text: string, audioCount: number, tag: "@Audio1" | "Audio1", maxLen: number): string => {
  if (audioCount <= 0 || hasAudioRefTag(text)) return text.slice(0, maxLen);
  return `Use ${tag} for the voice and audio. ${text}`.trim().slice(0, maxLen);
};

/** Соотношения сторон, которые принимает Muse Image 2.0 (плюс auto). */
const MUSE_IMAGE_ASPECTS = new Set(["1:1", "16:9", "9:16", "3:2", "2:3", "4:3", "3:4", "5:4", "4:5", "21:9", "4:1", "1:4", "auto"]);

/** Чистая сборка тела запроса createTask: без сети, проверяется тестами. null - модель недоступна или не хватает файлов. */
export function buildKieTask(req: KieBuildInput): { ok: true; body: KieTaskBody } | { ok: false; error: "unavailable" | "refs" } {
  const kieModel = KIE_MODEL_IDS[req.model];
  const model = contentModel(req.model);
  if (!kieModel || model.id !== req.model || model.later) return { ok: false, error: "unavailable" };
  const prompt = req.prompt.trim().slice(0, model.promptMaxChars);
  const p = req.params;

  if (model.group === "image") {
    const size = model.sizes?.includes(str(p["size"], "1K")) ? str(p["size"], "1K") : "1K";
    const refsLimit = maxSlotItems(model, "refs");
    const refs = (req.refs.refs ?? []).slice(0, refsLimit);
    if (model.id === "muse-image-2") {
      // Muse Image 2.0: только prompt, aspect_ratio, resolution, output_format, images.
      // Лишние поля (n, model внутри input) и пустые строки дают 422, поэтому незаданное поле просто опускаем.
      if (!prompt) return { ok: false, error: "unavailable" };
      const input: Record<string, unknown> = { prompt };
      const aspect = (req.aspect || "").trim();
      if (aspect && MUSE_IMAGE_ASPECTS.has(aspect)) input["aspect_ratio"] = aspect;
      if (size === "1K" || size === "2K") input["resolution"] = size;
      input["output_format"] = "png";
      const images = refs.filter((u) => /^https?:\/\//i.test(u)).slice(0, 10);
      if (images.length) input["images"] = images;
      return { ok: true, body: { model: kieModel, input } };
    }
    if (model.id === "nano-banana-2-lite") {
      return { ok: true, body: { model: kieModel, input: { prompt, aspect_ratio: req.aspect || "auto", ...(refs.length ? { image_urls: refs } : {}) } } };
    }
    if (model.id === "gpt-image-2") {
      // 2K не умеет 4:5 - такую картинку делаем в 1K, а не меняем кадр.
      const resolution = size === "2K" && req.aspect === "4:5" ? "1K" : size;
      const input: Record<string, unknown> = { prompt, aspect_ratio: req.aspect || "auto", resolution };
      if (refs.length) return { ok: true, body: { model: "gpt-image-2-image-to-image", input: { ...input, input_urls: refs } } };
      return { ok: true, body: { model: kieModel, input } };
    }
    return {
      ok: true,
      body: { model: kieModel, input: { prompt, aspect_ratio: req.aspect || "auto", resolution: size, output_format: "jpg", ...(refs.length ? { image_input: refs } : {}) } },
    };
  }

  if (model.group === "avatar") {
    const image_url = first(req.refs.speaker);
    const audio_url = first(req.refs.speech);
    if (!image_url || !audio_url) return { ok: false, error: "refs" };
    return { ok: true, body: { model: kieModel, input: { image_url, audio_url, prompt: prompt.slice(0, model.promptMaxChars) } } };
  }

  // Видео.
  const d = model.duration ?? { min: 4, max: 15, def: 5 };
  const duration = Math.round(Math.min(d.max, Math.max(d.min, num(p["duration"], d.def))));
  const aspects = videoAspects(model);
  const aspect_ratio = aspects.includes(req.aspect) ? req.aspect : aspects[0];
  const qualities = videoQualities(model);
  const q = str(p["quality"], "720p");
  const resolution = (qualities.includes(q) ? q : "720p").toLowerCase();
  const firstFrame = first(req.refs.firstFrame);
  const lastFrame = first(req.refs.lastFrame);
  const imageRefs = req.refs.imageRefs ?? [];

  if (model.id === "muse-video-2") {
    if (!prompt) return { ok: false, error: "unavailable" };
    const refImages = Array.from(new Set([...(firstFrame ? [firstFrame] : []), ...imageRefs])).slice(0, maxSlotItems(model, "imageRefs"));
    const audioCount = req.refs.audioRefs?.length ?? 0;
    const baseMusePrompt = withAudioRefHint(prompt, audioCount, "@Audio1", model.promptMaxChars);
    const musePrompt =
      firstFrame && !/@Image1\b/.test(baseMusePrompt)
        ? `Use @Image1 as the first frame. ${baseMusePrompt}`.slice(0, model.promptMaxChars)
        : baseMusePrompt.slice(0, model.promptMaxChars);
    const input: Record<string, unknown> = {
      prompt: musePrompt,
      ratio: aspect_ratio,
      duration,
      resolution: "720p",
    };
    if (refImages.length) input["reference_images"] = refImages;
    if (req.refs.videoRefs?.length) input["reference_videos"] = req.refs.videoRefs.slice(0, maxSlotItems(model, "videoRefs"));
    if (req.refs.audioRefs?.length) input["reference_audios"] = req.refs.audioRefs.slice(0, maxSlotItems(model, "audioRefs"));
    input["prompt"] = prepareVideoSpeechPrompt(musePrompt);
    const prevVideo = typeof p["previous_video"] === "string" ? p["previous_video"].trim() : "";
    if (/^https?:\/\//.test(prevVideo)) input["previous_video"] = prevVideo;
    return { ok: true, body: { model: kieModel, input } };
  }

  if (model.id === "google-omni-flash") {
    const input: Record<string, unknown> = { prompt: prepareVideoSpeechPrompt(prompt), duration, aspect_ratio, resolution };
    if (firstFrame) input["first_frame_url"] = firstFrame;
    else if (imageRefs.length) input["image_urls"] = imageRefs.slice(0, maxSlotItems(model, "imageRefs"));
    return { ok: true, body: { model: kieModel, input } };
  }

  if (model.id === "happywan" || model.id === "happywan-prime") {
    const hwResolution = (qualities.includes(q) ? q : "720p").toUpperCase();
    const hasFrames = Boolean(firstFrame || lastFrame);
    const hwAudioCount = hasFrames ? 0 : (req.refs.audioRefs?.length ?? 0);
    const input: Record<string, unknown> = {
      prompt: withAudioRefHint(prompt, hwAudioCount, "Audio1", model.promptMaxChars),
      duration,
      aspect_ratio,
      resolution: hwResolution,
      audio: hwAudioCount > 0 ? true : p["sound"] !== false,
    };
    input["prompt"] = prepareVideoSpeechPrompt(String(input["prompt"]), { audioEnabled: input["audio"] === true });
    if (hasFrames) {
      if (firstFrame) input["first_frame_url"] = firstFrame;
      if (lastFrame) input["last_frame_url"] = lastFrame;
    } else {
      if (imageRefs.length) input["reference_image_urls"] = imageRefs.slice(0, maxSlotItems(model, "imageRefs"));
      if (req.refs.videoRefs?.length) input["reference_video_urls"] = req.refs.videoRefs.slice(0, maxSlotItems(model, "videoRefs"));
      if (p["_reference_only"] === true && req.refs.videoRefs?.length) input["reference_task_type"] = "reference";
      if (hwAudioCount > 0) input["reference_audio_urls"] = req.refs.audioRefs!.slice(0, maxSlotItems(model, "audioRefs"));
    }
    return { ok: true, body: { model: kieModel, input } };
  }

  // Seedance 2.0/2.5/2.6: первый/последний кадр взаимоисключающие с референсами - кадр важнее.
  const refsAllowed = !firstFrame;
  const sdAudioCount = refsAllowed ? (req.refs.audioRefs?.length ?? 0) : 0;
  const input: Record<string, unknown> = {
    prompt: withAudioRefHint(prompt, sdAudioCount, "@Audio1", model.promptMaxChars),
    duration,
    aspect_ratio,
    resolution,
    generate_audio: sdAudioCount > 0 ? true : p["sound"] !== false,
  };
  input["prompt"] = prepareVideoSpeechPrompt(String(input["prompt"]), { audioEnabled: input["generate_audio"] === true });
  if (firstFrame) {
    input["first_frame_url"] = firstFrame;
    if (lastFrame) input["last_frame_url"] = lastFrame;
  }
  if (refsAllowed) {
    if (imageRefs.length) input["reference_image_urls"] = imageRefs.slice(0, maxSlotItems(model, "imageRefs"));
    if (req.refs.videoRefs?.length) input["reference_video_urls"] = req.refs.videoRefs.slice(0, maxSlotItems(model, "videoRefs"));
    if (sdAudioCount > 0) input["reference_audio_urls"] = req.refs.audioRefs!.slice(0, maxSlotItems(model, "audioRefs"));
  }
  return { ok: true, body: { model: kieModel, input } };
}

export type KieError = "no_credits" | "auth" | "busy" | "provider" | "not_configured";
export type KieCreate = { ok: true; taskId: string } | { ok: false; error: KieError; message: string };

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** Код ответа провайдера -> наша причина. Текст ошибки провайдера без ключа (ключ в ответах не бывает). */
export function kieErrorOf(code: number): KieError {
  if (code === 401 || code === 403) return "auth";
  if (code === 402) return "no_credits";
  if (code === 429 || code === 433 || code === 455 || code === 503) return "busy";
  return "provider";
}

async function kieFetch(path: string, init: RequestInit, fetchImpl: FetchLike): Promise<{ code: number; msg: string; data: unknown }> {
  const res = await fetchImpl(`${KIE_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${kieKey()}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
  let json: { code?: number; msg?: string; message?: string; data?: unknown } = {};
  try {
    json = (await res.json()) as typeof json;
  } catch {
    json = {};
  }
  const code = typeof json.code === "number" ? json.code : res.status;
  return { code, msg: String(json.msg ?? json.message ?? res.statusText ?? "").slice(0, 300), data: json.data };
}

export async function createKieTask(body: KieTaskBody, fetchImpl: FetchLike = fetch): Promise<KieCreate> {
  if (!isKieConfigured()) return { ok: false, error: "not_configured", message: "not configured" };
  try {
    const r = await kieFetch("/api/v1/jobs/createTask", { method: "POST", body: JSON.stringify(body) }, fetchImpl);
    const taskId = (r.data as { taskId?: unknown } | null)?.taskId;
    if (r.code === 200 && typeof taskId === "string" && taskId) return { ok: true, taskId };
    return { ok: false, error: kieErrorOf(r.code), message: `${r.code} ${r.msg}`.trim() };
  } catch (e) {
    return { ok: false, error: "provider", message: e instanceof Error ? e.message.slice(0, 200) : "network" };
  }
}

export type KieTaskState =
  | { state: "pending" }
  | { state: "success"; urls: string[] }
  | { state: "fail"; message: string };

export async function getKieTask(taskId: string, fetchImpl: FetchLike = fetch): Promise<KieTaskState> {
  try {
    const r = await kieFetch(`/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`, { method: "GET" }, fetchImpl);
    if (r.code !== 200) {
      // 422 - задачи нет у провайдера: дальше ждать нечего.
      if (r.code === 422) return { state: "fail", message: `${r.code} ${r.msg}`.trim() };
      return { state: "pending" };
    }
    const d = (r.data ?? {}) as { state?: string; resultJson?: string | null; failMsg?: string | null; failCode?: string | null };
    if (d.state === "success") {
      let urls: string[] = [];
      try {
        const parsed = JSON.parse(d.resultJson || "{}") as { resultUrls?: unknown };
        if (Array.isArray(parsed.resultUrls)) urls = parsed.resultUrls.filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u));
      } catch {
        urls = [];
      }
      return urls.length ? { state: "success", urls } : { state: "fail", message: "empty result" };
    }
    if (d.state === "fail") return { state: "fail", message: `${d.failCode ?? ""} ${d.failMsg ?? ""}`.trim().slice(0, 300) || "fail" };
    return { state: "pending" };
  } catch {
    return { state: "pending" };
  }
}

// Совместимость со старой заглушкой (когда CONTENT_GENERATION_LIVE = false).
export type GenerationRequest = { model: string; prompt: string; params: Record<string, unknown> };
export type GenerationStart = { ok: true; status: "queued"; stub: true } | { ok: false; error: "disabled" };
export async function startGeneration(_req: GenerationRequest): Promise<GenerationStart> {
  if (!CONTENT_GENERATION_LIVE) return { ok: true, status: "queued", stub: true };
  return { ok: false, error: "disabled" };
}
