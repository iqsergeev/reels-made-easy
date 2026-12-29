/**
 * Разбор ролика из ленты трендов: кадры, хук и темп по самому видео.
 * Списание - как за ответ OKI и только после успешного разбора. Повторный просмотр бесплатный.
 */
import {
  normalizeTrendBreakdown,
  trendVideoUrl,
  type TrendBreakdown,
  type TrendBreakdownResponse,
} from "./trends-feed";

const KIND = "trend-breakdown";
const TTL_MS = 6 * 3_600_000;
const MAX_ENTRIES = 200;

const cache = new Map<string, { at: number; breakdown: TrendBreakdown }>();
const inflight = new Map<string, Promise<TrendBreakdownResponse>>();
const failures = new Map<string, TrendBreakdownResponse>();

export function __resetTrendBreakdownCache(): void {
  cache.clear();
  inflight.clear();
  failures.clear();
}

const SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["hookVisual", "hookSpeech", "hookWhy", "pacing", "structure", "scenes"],
  properties: {
    hookVisual: { type: "string" },
    hookSpeech: { type: "string" },
    hookWhy: { type: "string" },
    pacing: { type: "string" },
    structure: { type: "string" },
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["startSec", "endSec", "frame", "onScreenText"],
        properties: {
          startSec: { type: "number" },
          endSec: { type: "number" },
          frame: { type: "string" },
          onScreenText: { type: "string" },
        },
      },
    },
  },
};

function instructions(lang: "ru" | "en"): string {
  return [
    "You analyze a short vertical video from its key frames, cut timestamps and speech transcript.",
    "hookVisual: what is on screen in the first 3 seconds. hookSpeech: what is said in the first 3 seconds, or an empty string if there is no speech. hookWhy: why this opening holds attention.",
    "pacing: editing rhythm and speech pace. structure: how the video is built from start to end.",
    "scenes: up to 10 scenes in order with startSec, endSec, frame (what is in the frame) and onScreenText (text visible on screen, or an empty string).",
    "Describe only what you actually see or hear. Do not invent numbers or statistics. If something is unknown, leave it empty.",
    "Do not name any third-party services. Use only the short dash (-).",
    lang === "en"
      ? "Write in English."
      : "Write in Russian, without English terms such as hook, CTA, POV.",
  ].join(" ");
}

export async function breakdownTrendVideo(input: {
  userId: string;
  url: string;
  caption?: string | undefined;
  lang: "ru" | "en";
  poll?: boolean | undefined;
}): Promise<TrendBreakdownResponse> {
  const video = trendVideoUrl(input.url);
  if (!video) return { ok: false, error: "invalid_url" };
  const key = input.userId + "|" + input.lang + "|" + video.url;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS)
    return { ok: true, breakdown: hit.breakdown, cached: true, credits: 0 };
  const running = inflight.get(key);
  if (running) return running;
  const failed = failures.get(key);
  failures.delete(key);
  if (input.poll) return failed ?? { ok: false, error: "failed" };
  const job = run(input, video, key)
    .catch((): TrendBreakdownResponse => ({ ok: false, error: "failed" }))
    .then((out) => {
      if (!out.ok) {
        if (failures.size >= MAX_ENTRIES) failures.clear();
        failures.set(key, out);
      }
      return out;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

async function run(
  input: { userId: string; caption?: string | undefined; lang: "ru" | "en" },
  video: { platform: "instagram" | "tiktok"; url: string },
  key: string,
): Promise<TrendBreakdownResponse> {
  const { okiCreditsGate, chargeAiUsage } = await import("./oki-billing.server");
  const gate = await okiCreditsGate(input.userId);
  if (!gate.ok) return { ok: false, error: "no_credits" };
  const { assertOkiPaid, OkiNotPaidError } = await import("./ai-client.server");
  try {
    await assertOkiPaid(input.userId);
  } catch (err) {
    return { ok: false, error: err instanceof OkiNotPaidError ? "subscription" : "failed" };
  }

  const { extractTrendMedia, transcribeTrendAudio } = await import("./reel-link-prompt.server");
  let extracted: Awaited<ReturnType<typeof extractTrendMedia>>;
  try {
    extracted = await extractTrendMedia(video);
  } catch {
    return { ok: false, error: "download_failed" };
  }
  if (!extracted.ok)
    return {
      ok: false,
      error: extracted.error === "unavailable" ? "unavailable" : "download_failed",
    };
  const media = extracted.media;
  const transcript = media.audioBuffer
    ? await transcribeTrendAudio(media.audioBuffer).catch(() => "")
    : "";
  const caption = (media.caption || input.caption || "").slice(0, 800);
  const prompt = [
    "Duration (s): " + media.durationSec,
    "Key frame timestamps (s): " + media.timestamps.join(", "),
    "Detected cuts (s): " +
      (media.cutTimestamps.length ? media.cutTimestamps.join(", ") : "none detected"),
    caption ? "Caption: " + caption : "",
    transcript ? "Speech transcript: " + transcript.slice(0, 1500) : "Speech transcript: unavailable",
  ]
    .filter(Boolean)
    .join("\n");

  const [
    { openaiResponsesText },
    { VIDEO_VISION_ANALYSIS_MODEL },
    { stripJsonFence },
    { collectAiUsage },
  ] = await Promise.all([
    import("./openai-client.server"),
    import("./ai-models"),
    import("./ai-model-call.server"),
    import("./ai-usage.server"),
  ]);
  try {
    const { result, calls, scope } = await collectAiUsage(() =>
      openaiResponsesText({
        model: VIDEO_VISION_ANALYSIS_MODEL,
        instructions: instructions(input.lang),
        input: prompt,
        images: media.frames,
        json: { name: "trend_breakdown", schema: SCHEMA },
        maxOutputTokens: 2500,
        timeoutMs: 90_000,
        userId: input.userId,
        kind: KIND,
      }),
    );
    const breakdown = normalizeTrendBreakdown(JSON.parse(stripJsonFence(result)), {
      durationSec: media.durationSec,
      cutTimestamps: media.cutTimestamps,
      frames: media.frames.length,
      transcript,
    });
    if (!breakdown) return { ok: false, error: "failed" };
    const info = await chargeAiUsage({
      userId: input.userId,
      calls,
      scope,
      admin: gate.admin,
      account: gate.account,
      billableKinds: [KIND],
      kind: "oki_chat",
    });
    if (cache.size >= MAX_ENTRIES) {
      const first = cache.keys().next().value;
      if (first) cache.delete(first);
    }
    cache.set(key, { at: Date.now(), breakdown });
    return { ok: true, breakdown, cached: false, credits: info?.credits ?? 0 };
  } catch (err) {
    console.error("[trend-breakdown] failed", err instanceof Error ? err.message : String(err));
    return { ok: false, error: "failed" };
  }
}
