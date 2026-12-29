/**
 * Серверный пайплайн «Повторить ролик по ссылке» (MVP):
 * 1) Извлечение медиа: embed-парсер + fallback yt-dlp + ручной mp4, 8-12 кадров через ffmpeg,
 *    аудиодорожка -> ElevenLabs STT, немедленное удаление временного mp4.
 * 2) Vision-разбор видео: СТРОГО через OpenAI gpt-6.3-astra (Responses API).
 * 3) Генерация продакшн-промпта и адаптация текста: на текущей модели (grok-4.20 через callAiModelText).
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { SMART_FLAGSHIP, VIDEO_VISION_ANALYSIS_MODEL } from "./ai-models";
import { okiXaiModel } from "./ai-client.server";
import { callAiModelText, stripJsonFence } from "./ai-model-call.server";
import { openaiResponsesText } from "./openai-client.server";
import { OKI_STT_MODEL } from "./oki-voice";
import {
  MAX_MP4_UPLOAD_BYTES,
  MAX_REEL_DURATION_SEC,
  REEL_PROMPT_JSON_SCHEMA,
  REEL_VISION_JSON_SCHEMA,
  normalizeCinematicModel,
  normalizeVisionAnalysis,
  parseInstagramReelUrl,
  type CinematicVideoModelId,
  type ReelPromptResult,
  type ReelVisionAnalysis,
} from "./reel-link-prompt";

const execute = promisify(execFile);

const EMBED_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

export type ExtractedReelMedia = {
  frames: string[];
  timestamps: number[];
  cutTimestamps: number[];
  durationSec: number;
  caption: string;
  hasFace: boolean;
  audioBuffer: Buffer | null;
  source: "embed" | "yt-dlp" | "upload";
};

export type ReelLinkDeps = {
  extractMedia?: (input: {
    url?: string | undefined;
    mp4Buffer?: Buffer | undefined;
  }) => Promise<{ ok: true; media: ExtractedReelMedia } | { ok: false; error: string }>;
  transcribeAudio?: (audio: Buffer) => Promise<string>;
  visionCall?: (p: {
    model: string;
    instructions: string;
    input: string;
    images: string[];
    json: { name: string; schema: Record<string, unknown> };
    userId: string;
  }) => Promise<string>;
  promptCall?: (p: {
    instructions: string;
    input: string;
    json: { name: string; schema: Record<string, unknown> };
    userId: string;
  }) => Promise<string>;
  loadAuthorSummary?: (userId: string) => Promise<string>;
};

let testDeps: ReelLinkDeps | null = null;

/** Только для тестов. */
export function __setReelLinkTestDeps(deps: ReelLinkDeps | null): void {
  testDeps = deps;
}

function decodeHtmlEntities(text: string): string {
  const map: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    "#39": "'",
    apos: "'",
    nbsp: " ",
  };
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return map[code.toLowerCase()] ?? m;
  });
}

const IG_APP_ID = "936619743392459";
const SHORTCODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/** Короткий код рилса -> числовой id медиа. Нужен, чтобы отличить недоступный ролик от сбоя скачивания. */
export function instagramShortcodeToMediaId(code: string): string | null {
  if (!/^[A-Za-z0-9_-]{5,40}$/.test(code)) return null;
  let id = 0n;
  for (const ch of code) {
    const idx = SHORTCODE_ALPHABET.indexOf(ch);
    if (idx < 0) return null;
    id = id * 64n + BigInt(idx);
  }
  return id.toString();
}

function cookieValue(header: string | null, name: string): string {
  if (!header) return "";
  const match = new RegExp("(?:^|,\\s*)" + name + "=([^;]+)").exec(header);
  return match?.[1] ? decodeURIComponent(match[1]) : "";
}

async function instagramMediaMissing(code: string): Promise<boolean> {
  const mediaId = instagramShortcodeToMediaId(code);
  if (!mediaId) return false;
  try {
    const home = await fetch("https://www.instagram.com/", {
      headers: { "User-Agent": EMBED_UA },
      signal: AbortSignal.timeout(10_000),
    });
    const setCookies =
      typeof home.headers.getSetCookie === "function" ? home.headers.getSetCookie() : [];
    const csrf =
      setCookies.map((line) => cookieValue(line, "csrftoken")).find(Boolean) ||
      cookieValue(home.headers.get("set-cookie"), "csrftoken");
    const res = await fetch(
      "https://www.instagram.com/api/v1/web/get_ruling_for_content/?content_type=MEDIA&target_id=" +
        mediaId,
      {
        headers: {
          "User-Agent": EMBED_UA,
          "X-IG-App-ID": IG_APP_ID,
          Accept: "application/json",
          ...(csrf ? { "X-CSRFToken": csrf, Cookie: "csrftoken=" + csrf } : {}),
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    const json = (await res.json().catch(() => null)) as {
      status?: string;
      message?: string;
    } | null;
    const message = String(json?.message ?? "").toLowerCase();
    return json?.status === "fail" && /cannot be found|not found|unavailable/.test(message);
  } catch {
    return false;
  }
}

async function downloadEmbedVideo(
  code: string,
  videoPath: string,
): Promise<{ ok: boolean; caption: string }> {
  const paths = [
    "https://www.instagram.com/reel/" + code + "/embed/captioned/",
    "https://www.instagram.com/p/" + code + "/embed/captioned/",
  ];
  let caption = "";
  for (const embedUrl of paths) {
    try {
      const embedRes = await fetch(embedUrl, {
        headers: { "User-Agent": EMBED_UA, "Accept-Language": "ru-RU,ru;q=0.9" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!embedRes.ok) continue;
      const html = await embedRes.text();
      caption = caption || embedCaption(html);
      const mediaUrl = embedVideoUrl(html);
      if (!mediaUrl) continue;
      const mp4Res = await fetch(mediaUrl, {
        headers: { "User-Agent": EMBED_UA, Referer: "https://www.instagram.com/" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!mp4Res.ok) continue;
      const buf = Buffer.from(await mp4Res.arrayBuffer());
      if (buf.length > 0 && buf.length <= MAX_MP4_UPLOAD_BYTES * 2) {
        await writeFile(videoPath, buf);
        return { ok: true, caption };
      }
    } catch {
      /* следующий адрес встраивания */
    }
  }
  return { ok: false, caption };
}

async function downloadWithYtDlp(canonicalUrl: string, videoPath: string): Promise<boolean> {
  const bins = ["yt-dlp", "/usr/local/bin/yt-dlp"];
  for (const bin of bins) {
    try {
      await execute(
        bin,
        [
          "--no-playlist",
          "--max-filesize",
          "80M",
          "-f",
          "best[ext=mp4]/best",
          "-o",
          videoPath,
          canonicalUrl,
        ],
        { timeout: 45_000 },
      );
      const st = await stat(videoPath);
      if (st.size > 0) return true;
    } catch {
      /* нет бинарника или ролик не отдался */
    }
  }
  return false;
}

function embedVideoUrl(html: string): string | null {
  const m = /video_url\\*"\s*:\s*\\*"(.*?)\\*"/.exec(html);
  if (!m || !m[1]) return null;
  const url = m[1]
    .replace(/\\\\\//g, "/")
    .replace(/\\\//g, "/")
    .replace(/\\\\u0026/g, "&")
    .replace(/\\u0026/g, "&")
    .replace(/\\+$/, "");
  return /^https:\/\//.test(url) ? url : null;
}

function embedCaption(html: string): string {
  const start = html.indexOf('class="Caption"');
  if (start < 0) return "";
  const open = html.indexOf(">", start);
  let end = html.indexOf('<div class="CaptionComments"', open);
  if (end < 0) end = html.indexOf("</div>", open);
  if (end < 0) return "";
  const inner = html
    .slice(open + 1, end)
    .replace(/<a[^>]*class="CaptionUsername"[^>]*>.*?<\/a>/s, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeHtmlEntities(inner)
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, 1200);
}

function computeTimestamps(durationSec: number, cutTimestamps: number[], target = 10): number[] {
  const dur = Math.max(1, Math.min(MAX_REEL_DURATION_SEC, durationSec || 10));
  const count = Math.max(8, Math.min(12, target));
  const picks = new Set<number>();
  for (const t of cutTimestamps) {
    if (Number.isFinite(t) && t > 0.2 && t < dur - 0.2) {
      picks.add(Number(Math.min(dur - 0.1, t + 0.25).toFixed(2)));
    }
    if (picks.size >= Math.floor(count / 2)) break;
  }
  for (let i = 0; i < count && picks.size < count; i++) {
    const ts = Number(Math.max(0.15, Math.min(dur - 0.15, (dur * (i + 0.5)) / count)).toFixed(2));
    picks.add(ts);
  }
  return [...picks].sort((a, b) => a - b).slice(0, 12);
}

async function extractMediaReal(input: {
  url?: string | undefined;
  mp4Buffer?: Buffer | undefined;
  /** Только каноническая ссылка TikTok из ленты трендов. */
  tiktokUrl?: string | undefined;
}): Promise<{ ok: true; media: ExtractedReelMedia } | { ok: false; error: string }> {
  const dir = await mkdtemp(join(tmpdir(), "xreels-link-srv-"));
  const videoPath = join(dir, "source.mp4");
  let caption = "";
  let source: "embed" | "yt-dlp" | "upload" = "upload";

  try {
    if (input.mp4Buffer && input.mp4Buffer.length > 0) {
      if (input.mp4Buffer.length > MAX_MP4_UPLOAD_BYTES) {
        return { ok: false, error: "file_too_large" };
      }
      await writeFile(videoPath, input.mp4Buffer);
      source = "upload";
    } else if (input.tiktokUrl) {
      if (!/^https:\/\/www\.tiktok\.com\/@[A-Za-z0-9._]+\/video\/\d+$/.test(input.tiktokUrl)) {
        return { ok: false, error: "invalid_url" };
      }
      if (!(await downloadWithYtDlp(input.tiktokUrl, videoPath))) return { ok: false, error: "download_failed" };
      source = "yt-dlp";
    } else if (input.url) {
      const parsed = parseInstagramReelUrl(input.url);
      if (!parsed.ok) return { ok: false, error: parsed.error };

      const embedded = await downloadEmbedVideo(parsed.code, videoPath);
      caption = embedded.caption;
      let downloaded = embedded.ok;
      if (downloaded) source = "embed";

      if (!downloaded) {
        downloaded = await downloadWithYtDlp(parsed.canonicalUrl, videoPath);
        if (downloaded) source = "yt-dlp";
      }

      if (!downloaded) {
        const missing = await instagramMediaMissing(parsed.code);
        return { ok: false, error: missing ? "unavailable" : "download_failed" };
      }
    } else {
      return { ok: false, error: "empty" };
    }

    let durationSec = 12;
    let hasAudio = false;
    try {
      const { stdout } = await execute(
        "ffprobe",
        ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", videoPath],
        { timeout: 15_000 },
      );
      const parsed = JSON.parse(stdout || "{}") as {
        format?: { duration?: string };
        streams?: Array<{ codec_type?: string }>;
      };
      const rawDur = Number(parsed.format?.duration);
      if (Number.isFinite(rawDur) && rawDur > 0) {
        durationSec = Math.min(MAX_REEL_DURATION_SEC, Math.max(1, Math.round(rawDur * 10) / 10));
      }
      hasAudio = Boolean(parsed.streams?.some((s) => s.codec_type === "audio"));
    } catch {
      /* значения по умолчанию */
    }

    const cutTimestamps: number[] = [];
    try {
      const { stderr } = await execute(
        "ffmpeg",
        [
          "-hide_banner",
          "-i",
          videoPath,
          "-t",
          String(MAX_REEL_DURATION_SEC),
          "-vf",
          "select='gt(scene,0.32)',showinfo",
          "-f",
          "null",
          "-",
        ],
        { timeout: 25_000, maxBuffer: 4 * 1024 * 1024 },
      );
      const re = /pts_time:([0-9.]+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(stderr || "")) !== null) {
        const t = Number(m[1]);
        if (Number.isFinite(t) && t > 0.3 && t < MAX_REEL_DURATION_SEC) {
          cutTimestamps.push(Number(t.toFixed(2)));
        }
      }
    } catch {
      /* без склеек */
    }

    const timestamps = computeTimestamps(durationSec, cutTimestamps, 10);
    const frames: string[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const framePath = join(dir, "frame-" + i + ".jpg");
      try {
        await execute(
          "ffmpeg",
          [
            "-y",
            "-loglevel",
            "error",
            "-ss",
            String(timestamps[i]),
            "-i",
            videoPath,
            "-frames:v",
            "1",
            "-vf",
            "scale='min(720,iw)':-2",
            "-q:v",
            "4",
            framePath,
          ],
          { timeout: 15_000 },
        );
        const buf = await readFile(framePath);
        if (buf.length > 0) frames.push("data:image/jpeg;base64," + buf.toString("base64"));
      } catch {
        /* пропускаем кадр */
      }
    }
    if (!frames.length) return { ok: false, error: "no_frames" };

    let audioBuffer: Buffer | null = null;
    if (hasAudio) {
      const audioPath = join(dir, "audio.mp3");
      try {
        await execute(
          "ffmpeg",
          [
            "-y",
            "-loglevel",
            "error",
            "-i",
            videoPath,
            "-t",
            String(MAX_REEL_DURATION_SEC),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-b:a",
            "48k",
            audioPath,
          ],
          { timeout: 25_000 },
        );
        const raw = await readFile(audioPath);
        if (raw.length > 512) audioBuffer = raw;
      } catch {
        audioBuffer = null;
      }
    }

    return {
      ok: true,
      media: {
        frames,
        timestamps,
        cutTimestamps,
        durationSec,
        caption,
        hasFace: false,
        audioBuffer,
        source,
      },
    };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function transcribeAudioReal(audio: Buffer): Promise<string> {
  const key = process.env["ELEVENLABS_API_KEY"]?.trim();
  if (!key || !key.startsWith("sk_")) return "";
  try {
    const form = new FormData();
    form.append("model_id", OKI_STT_MODEL);
    form.append(
      "file",
      new Blob([new Uint8Array(audio)], { type: "audio/mpeg" }),
      "reel-audio.mp3",
    );
    const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
      method: "POST",
      headers: { "xi-api-key": key },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return "";
    const json = (await res.json().catch(() => null)) as { text?: string } | null;
    return typeof json?.text === "string" ? json.text.trim().slice(0, 2000) : "";
  } catch {
    return "";
  }
}

/** Кадры и звук ролика из ленты трендов. */
/** Ролик ленты скачивает сервис трендов: с основного сервера площадки бывают недоступны. */
async function fetchTrendVideo(url: string): Promise<Buffer | null> {
  const base = (process.env["TRENDS_SERVICE_URL"] ?? "").trim().replace(/\/+$/, "");
  const token = (process.env["TRENDS_SERVICE_TOKEN"] ?? "").trim();
  if (!base || !token) return null;
  try {
    const res = await fetch(base + "/media?url=" + encodeURIComponent(url), {
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("video/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 0 && buf.length <= MAX_MP4_UPLOAD_BYTES ? buf : null;
  } catch {
    return null;
  }
}

export async function extractTrendMedia(video: { platform: "instagram" | "tiktok"; url: string }) {
  if (testDeps?.extractMedia) return testDeps.extractMedia({ url: video.url });
  const mp4Buffer = await fetchTrendVideo(video.url);
  if (mp4Buffer) return extractMediaReal({ mp4Buffer });
  if (video.platform === "tiktok") return extractMediaReal({ tiktokUrl: video.url });
  return { ok: false as const, error: "download_failed" };
}

export async function transcribeTrendAudio(audio: Buffer): Promise<string> {
  if (testDeps?.transcribeAudio) return testDeps.transcribeAudio(audio);
  const text = await transcribeAudioReal(audio);
  if (text) return text;
  const { loadLocalVoiceConfig, localTranscribe } = await import("./oki-local-voice.server");
  const cfg = await loadLocalVoiceConfig();
  if (!cfg) return "";
  const local = await localTranscribe(cfg, new Uint8Array(audio), "audio/mpeg", { timeoutMs: 30_000 });
  return (local ?? "").trim().slice(0, 2000);
}

async function loadAuthorSummaryReal(userId: string): Promise<string> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { loadAuthorContext } = await import("./author-context.server");
    const ctx = await loadAuthorContext(supabaseAdmin, {
      userId,
      accountId: null,
      format: "video",
      purpose: "generation",
      lang: "ru",
    });
    if (!ctx) return "";
    return ctx.input.slice(0, 1200);
  } catch {
    return "";
  }
}

const VISION_INSTRUCTIONS = [
  "Ты профессиональный режиссёр монтажа и оператор вертикальных видео 9:16.",
  "Проанализируй переданные ключевые кадры видео, тайминги склеек и описание.",
  "Верни СТРОГО валидный JSON по схеме: сцены (scenes), визуальный стиль (visualStyle), движение камеры (cameraMotion), ритм монтажа (pacing), визуальный хук (hook), сюжетная дуга (storyArc), рекомендуемый режим с лицом (recommendedMode: 'talking_head' если человек в кадре говорит в камеру большую часть ролика, иначе 'cinematic'), наличие лица (hasFace).",
  "Пиши на русском языке, лаконично и по делу. Используй только короткое тире (-), никогда не используй длинное тире.",
].join(" ");

const PROMPT_INSTRUCTIONS = [
  "Ты креативный продюсер и промпт-инженер для видеогенерации.",
  "На основе JSON-разбора сцен, расшифровки речи и ниши автора собери:",
  "1) prompt - детальный продакшн-промпт на английском языке для выбранной видеомодели (9:16, композиция, свет, движение камеры, переходы, динамика, настроение, без водяных знаков и без копирования чужого лица).",
  "2) adaptedScript - короткий адаптированный сценарий/реплику на русском языке под нишу автора (или пустую строку, если ролик без речи).",
  "Используй только короткое тире (-). Верни СТРОГО JSON по схеме.",
].join(" ");

export type AnalyzeReelLinkInput = {
  userId: string;
  url?: string | undefined;
  mp4Buffer?: Buffer | undefined;
  targetModel?: string | undefined;
};

export type AnalyzeReelLinkOutcome =
  | { ok: true; result: ReelPromptResult }
  | {
      ok: false;
      error:
        | "empty"
        | "invalid_url"
        | "file_too_large"
        | "download_failed"
        | "unavailable"
        | "no_frames"
        | "vision_failed"
        | "prompt_failed";
    };

/**
 * Главный серверный пайплайн:
 * - Извлекает кадры и аудио (удаляя исходный mp4)
 * - Делает vision-анализ СТРОГО через OpenAI gpt-6.3-astra (Responses API)
 * - Генерирует продакшн-промпт на текущей модели (grok-4.20)
 */
export async function analyzeReelLink(
  input: AnalyzeReelLinkInput,
): Promise<AnalyzeReelLinkOutcome> {
  const targetModel: CinematicVideoModelId = normalizeCinematicModel(input.targetModel);
  const extractFn = testDeps?.extractMedia ?? extractMediaReal;
  const sttFn = testDeps?.transcribeAudio ?? transcribeAudioReal;
  const authorFn = testDeps?.loadAuthorSummary ?? loadAuthorSummaryReal;

  const extracted = await extractFn({ url: input.url, mp4Buffer: input.mp4Buffer });
  if (!extracted.ok) {
    const code = extracted.error;
    if (
      code === "empty" ||
      code === "invalid_url" ||
      code === "file_too_large" ||
      code === "download_failed" ||
      code === "unavailable" ||
      code === "no_frames"
    ) {
      return { ok: false, error: code };
    }
    return { ok: false, error: "download_failed" };
  }

  const { media } = extracted;

  const [transcript, authorSummary] = await Promise.all([
    media.audioBuffer ? sttFn(media.audioBuffer).catch(() => "") : Promise.resolve(""),
    authorFn(input.userId).catch(() => ""),
  ]);

  const visionPrompt = [
    "Длительность ролика: " + media.durationSec + " с.",
    "Тайминги ключевых кадров (с): " + media.timestamps.join(", ") + ".",
    media.cutTimestamps.length
      ? "Обнаруженные склейки (с): " + media.cutTimestamps.join(", ") + "."
      : "",
    media.caption ? "Подпись к ролику: " + media.caption : "",
    transcript ? "Фрагмент речи: " + transcript.slice(0, 600) : "",
  ]
    .filter(Boolean)
    .join("\n");

  let analysis: ReelVisionAnalysis;
  try {
    const rawVision = testDeps?.visionCall
      ? await testDeps.visionCall({
          model: VIDEO_VISION_ANALYSIS_MODEL,
          instructions: VISION_INSTRUCTIONS,
          input: visionPrompt,
          images: media.frames,
          json: { name: "reel_vision_analysis", schema: REEL_VISION_JSON_SCHEMA },
          userId: input.userId,
        })
      : await openaiResponsesText({
          model: VIDEO_VISION_ANALYSIS_MODEL,
          instructions: VISION_INSTRUCTIONS,
          input: visionPrompt,
          images: media.frames,
          json: { name: "reel_vision_analysis", schema: REEL_VISION_JSON_SCHEMA },
          maxOutputTokens: 2500,
          timeoutMs: 120_000,
          userId: input.userId,
          kind: "reel-link-vision",
        });

    const parsed = JSON.parse(stripJsonFence(rawVision));
    analysis = normalizeVisionAnalysis(parsed, {
      durationSec: media.durationSec,
      caption: media.caption,
      detectedFace: media.hasFace,
    });
  } catch (err) {
    console.error("[reel-link-vision] failed", err instanceof Error ? err.message : String(err));
    return { ok: false, error: "vision_failed" };
  }

  const promptInput = [
    "Целевая видеомодель: " + targetModel,
    "JSON-разбор сцен и стиля: " + JSON.stringify(analysis),
    transcript ? "Расшифровка речи из референса: " + transcript : "Речь в ролике отсутствует.",
    authorSummary ? "Контекст ниши автора: " + authorSummary : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  let prompt = "";
  let adaptedScript = "";
  try {
    const rawPrompt = testDeps?.promptCall
      ? await testDeps.promptCall({
          instructions: PROMPT_INSTRUCTIONS,
          input: promptInput,
          json: { name: "reel_production_prompt", schema: REEL_PROMPT_JSON_SCHEMA },
          userId: input.userId,
        })
      : await callAiModelText({
          call: SMART_FLAGSHIP,
          instructions: PROMPT_INSTRUCTIONS,
          input: promptInput,
          json: { name: "reel_production_prompt", schema: REEL_PROMPT_JSON_SCHEMA },
          maxOutputTokens: 1500,
          userId: input.userId,
          kind: "reel-link-prompt",
          preferOpenAi: false,
        });

    const parsedPrompt = JSON.parse(stripJsonFence(rawPrompt)) as {
      prompt?: string;
      adaptedScript?: string;
    };
    prompt = String(parsedPrompt.prompt ?? "").trim();
    adaptedScript = String(parsedPrompt.adaptedScript ?? "")
      .replace(/[—–]/g, "-")
      .trim();
  } catch (err) {
    console.error("[reel-link-prompt] failed", err instanceof Error ? err.message : String(err));
    return { ok: false, error: "prompt_failed" };
  }

  if (!prompt) return { ok: false, error: "prompt_failed" };

  return {
    ok: true,
    result: {
      prompt,
      adaptedScript,
      targetModel,
      recommendedMode: analysis.recommendedMode,
      analysis,
      transcript,
      visionModel: VIDEO_VISION_ANALYSIS_MODEL,
      promptModel: okiXaiModel(),
      source: media.source,
    },
  };
}
