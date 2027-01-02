/**
 * Серверная генерация и кеширование JPEG-постеров (первого кадра) для видео-карточек «Моего контента».
 * Решает проблему тёмных карточек в iOS Safari, который не декодирует первый кадр <video> в сетке без <img>/poster.
 * Постеры кешируются в Supabase Storage (generated-content/<user_id>/posters/<id>.jpg) и отдаются same-origin
 * по HMAC-подписанной ссылке /api/content/poster с Cache-Control: public, max-age=31536000, immutable.
 */
import { execFile } from "node:child_process";
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile as fsWriteFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { authorizeOkiVoiceRequest } from "./oki-voice.server";
import { GENERATED_BUCKET } from "./content-generation.server";
import { YAPPING_RECORDING_BUCKET, YAPPING_RECORDING_MODEL } from "./yapping-recording";

const execFileAsync = promisify(execFile);

const READY_REEL_BUCKET = "reel-ready-videos";
const DEFAULT_TTL_SECONDS = 7 * 86_400;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
const NO_STORE_CACHE = "private, no-store";

export type PosterKind = "gen" | "reel";

const IMAGE_EXTS = new Set(["jpg", "jpeg", "png", "webp", "avif", "heic", "heif", "gif", "bmp", "tif", "tiff"]);

/** Проверяет, что расширение файла относится к статичному изображению (не видео). */
export function isImagePosterExt(ext: string): boolean {
  return IMAGE_EXTS.has(ext.trim().replace(/^\./, "").toLowerCase());
}

/** Детерминированный путь кешированного JPEG-постера в бакете generated-content. */
export function posterStoragePath(userId: string, id: string): string {
  return `${userId}/posters/${id}.jpg`;
}

function posterSecret(): string {
  return (
    process.env["CONTENT_DOWNLOAD_SECRET"] ||
    process.env["SUPABASE_SECRET_KEY"] ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_PUBLISHABLE_KEY"] ||
    "xreels-download-dev-secret"
  );
}

function hmacHex(payload: string, secret = posterSecret()): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/**
 * Срок ссылки на постер выравниваем по суткам: в пределах одного дня ссылка на один и тот же постер
 * одинаковая, поэтому браузер берёт картинку из своего кеша (Cache-Control immutable) при повторном
 * открытии «Моего контента», а не качает все превью заново. Ссылка живёт от 7 до 8 суток.
 */
export function stablePosterExp(nowSec: number): number {
  const day = 86_400;
  return (Math.floor(nowSec / day) + 1 + Math.round(DEFAULT_TTL_SECONDS / day)) * day;
}

/** Строит same-origin ссылку /api/content/poster с серверной HMAC-подписью владельца. */
export function signContentPosterUrl(
  params: { kind: PosterKind; id: string; userId: string; ttlSeconds?: number; nowSec?: number | undefined },
  secret = posterSecret(),
): string {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const exp =
    params.ttlSeconds === undefined
      ? stablePosterExp(nowSec)
      : nowSec + params.ttlSeconds;
  const payload = `poster:${params.kind}:${params.id}:${params.userId}:${exp}`;
  const sig = hmacHex(payload, secret);
  const q = new URLSearchParams({
    kind: params.kind,
    id: params.id,
    u: params.userId,
    exp: String(exp),
    sig,
  });
  return `/api/content/poster?${q.toString()}`;
}

/** Проверяет HMAC-подпись и срок действия ссылки /api/content/poster. */
export function verifyContentPosterSignature(
  params: { kind: PosterKind; id: string; userId: string; exp: string; sig: string; nowSec?: number | undefined },
  secret = posterSecret(),
): boolean {
  const expNum = Number(params.exp);
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(expNum) || expNum <= nowSec) return false;
  if (!params.userId || !params.sig || !/^[0-9a-f]{64}$/i.test(params.sig)) return false;
  const expected = hmacHex(`poster:${params.kind}:${params.id}:${params.userId}:${Math.floor(expNum)}`, secret);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(params.sig, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Проверяет, что буфер - непустой валидный JPEG (FF D8 FF). */
export function isValidJpegBytes(bytes: Uint8Array | null | undefined): bytes is Uint8Array {
  return Boolean(bytes && bytes.length >= 200 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff);
}

async function runFfmpegFrame(
  input: string,
  outputPath: string,
  seekSec: number | null,
  timeoutMs: number,
  quality = 3,
): Promise<Uint8Array | null> {
  const args = ["-y", "-loglevel", "error"];
  if (seekSec !== null) args.push("-ss", String(seekSec));
  args.push(
    "-i",
    input,
    "-vframes",
    "1",
    "-q:v",
    String(quality),
    "-vf",
    "scale='min(720,iw)':-2",
    outputPath,
  );
  try {
    await execFileAsync("ffmpeg", args, { timeout: timeoutMs });
    const raw = await readFile(outputPath);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    return isValidJpegBytes(bytes) ? bytes : null;
  } catch {
    return null;
  }
}

/** Извлекает лёгкий JPEG-постер из буфера видео (кадр 0.1 с -> 0) или уменьшенное превью для фото (до 720px). */
export async function extractPosterJpegFromBuffer(mediaBytes: Uint8Array, ext = "mp4"): Promise<Uint8Array | null> {
  if (!mediaBytes.length) return null;
  const dir = await mkdtemp(join(tmpdir(), "xreels-poster-"));
  try {
    const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "mp4";
    const inputPath = join(dir, `input.${safeExt}`);
    const outputPath = join(dir, "poster.jpg");
    await fsWriteFile(inputPath, mediaBytes);
    if (isImagePosterExt(safeExt)) {
      return await runFfmpegFrame(inputPath, outputPath, null, 15_000, 4);
    }
    const atPointOne = await runFfmpegFrame(inputPath, outputPath, 0.1, 15_000, 3);
    if (atPointOne) return atPointOne;
    return await runFfmpegFrame(inputPath, outputPath, null, 15_000, 3);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Извлекает лёгкий JPEG-постер по подписанной URL видео или фото: сначала напрямую через ffmpeg, при сбое - через скачивание. */
export async function extractPosterJpegFromUrl(signedMediaUrl: string, ext = "mp4"): Promise<Uint8Array | null> {
  const isImage = isImagePosterExt(ext);
  const dir = await mkdtemp(join(tmpdir(), "xreels-poster-url-"));
  try {
    const outputPath = join(dir, "poster.jpg");
    if (isImage) {
      const directImg = await runFfmpegFrame(signedMediaUrl, outputPath, null, 15_000, 4);
      if (directImg) return directImg;
    } else {
      const direct = await runFfmpegFrame(signedMediaUrl, outputPath, 0.1, 15_000, 3);
      if (direct) return direct;
      const directZero = await runFfmpegFrame(signedMediaUrl, outputPath, null, 15_000, 3);
      if (directZero) return directZero;
    }
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
  try {
    const res = await fetch(signedMediaUrl, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return await extractPosterJpegFromBuffer(buf, ext);
  } catch {
    return null;
  }
}

/** Сохраняет JPEG-постер нового готового видео в generated-content/<user_id>/posters/<id>.jpg (best-effort). */
export async function saveGeneratedPosterFromBuffer(
  userId: string,
  id: string,
  videoBytes: Uint8Array,
  ext = "mp4",
): Promise<boolean> {
  try {
    const jpeg = await extractPosterJpegFromBuffer(videoBytes, ext);
    if (!jpeg) return false;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = posterStoragePath(userId, id);
    const { error } = await supabaseAdmin.storage
      .from(GENERATED_BUCKET)
      .upload(path, jpeg, { contentType: "image/jpeg", upsert: true });
    return !error;
  } catch (e) {
    console.error("save generated poster failed", id, e instanceof Error ? e.message : "unknown");
    return false;
  }
}

export type ResolvedPosterVideo = {
  bucket: string;
  filePath: string;
};

export type ContentPosterDeps = {
  authorizeBearer: (request: Request) => Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }>;
  readCachedPoster: (userId: string, id: string) => Promise<Uint8Array | null>;
  saveCachedPoster: (userId: string, id: string, jpeg: Uint8Array) => Promise<void>;
  resolveGenVideo: (id: string, userId: string) => Promise<ResolvedPosterVideo | null>;
  resolveReelVideo: (id: string, userId: string) => Promise<ResolvedPosterVideo | null>;
  signVideoUrl: (bucket: string, filePath: string) => Promise<string | null>;
  extractPoster: (signedVideoUrl: string, ext: string) => Promise<Uint8Array | null>;
  secret?: string;
  nowSec?: () => number;
};

const inFlightPoster = new Map<string, Promise<Uint8Array | null>>();

async function createRealDeps(): Promise<ContentPosterDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    authorizeBearer: authorizeOkiVoiceRequest,
    readCachedPoster: async (userId, id) => {
      const { data, error } = await supabaseAdmin.storage
        .from(GENERATED_BUCKET)
        .download(posterStoragePath(userId, id));
      if (error || !data) return null;
      const buf = new Uint8Array(await data.arrayBuffer());
      return isValidJpegBytes(buf) ? buf : null;
    },
    saveCachedPoster: async (userId, id, jpeg) => {
      await supabaseAdmin.storage
        .from(GENERATED_BUCKET)
        .upload(posterStoragePath(userId, id), jpeg, { contentType: "image/jpeg", upsert: true })
        .catch(() => undefined);
    },
    resolveGenVideo: async (id, userId) => {
      const { data, error } = await supabaseAdmin
        .from("generated_content")
        .select("id, user_id, kind, model, file_path")
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      if (error || !data) return null;
      const row = data as { kind: string; model: string; file_path: string | null };
      if (!row.file_path || (row.kind !== "video" && row.kind !== "avatar" && row.kind !== "image")) return null;
      const bucket = row.model === YAPPING_RECORDING_MODEL ? YAPPING_RECORDING_BUCKET : GENERATED_BUCKET;
      return { bucket, filePath: row.file_path };
    },
    resolveReelVideo: async (id, userId) => {
      const { data, error } = await supabaseAdmin
        .from("reel_batch_outputs")
        .select("id, object_path, reel_batches!inner(user_id)")
        .eq("id", id)
        .maybeSingle();
      if (error || !data) return null;
      const row = data as unknown as {
        object_path: string | null;
        reel_batches: { user_id: string } | { user_id: string }[] | null;
      };
      const batchOwner = Array.isArray(row.reel_batches) ? row.reel_batches[0]?.user_id : row.reel_batches?.user_id;
      if (!row.object_path || batchOwner !== userId) return null;
      return { bucket: READY_REEL_BUCKET, filePath: row.object_path };
    },
    signVideoUrl: async (bucket, filePath) => {
      const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUrl(filePath, 120);
      return error || !data?.signedUrl ? null : data.signedUrl;
    },
    extractPoster: extractPosterJpegFromUrl,
  };
}

function jpegResponse(bytes: Uint8Array): Response {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Response(copy, {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(copy.byteLength),
      "Cache-Control": IMMUTABLE_CACHE,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Обработчик GET /api/content/poster. */
export async function handleContentPoster(request: Request, deps?: ContentPosterDeps): Promise<Response> {
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const id = url.searchParams.get("id") ?? "";
  if ((kind !== "gen" && kind !== "reel") || !UUID_RE.test(id)) {
    return Response.json({ error: "bad_request" }, { status: 400, headers: { "Cache-Control": NO_STORE_CACHE } });
  }

  const d = deps ?? (await createRealDeps());
  let userId: string | null = null;

  const authHeader = request.headers.get("authorization") ?? request.headers.get("Authorization") ?? "";
  if (authHeader.startsWith("Bearer ")) {
    const auth = await d.authorizeBearer(request);
    if (!auth.ok) {
      return Response.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": NO_STORE_CACHE } });
    }
    userId = auth.userId;
  } else {
    const u = url.searchParams.get("u") ?? "";
    const exp = url.searchParams.get("exp") ?? "";
    const sig = url.searchParams.get("sig") ?? "";
    const valid = verifyContentPosterSignature(
      { kind, id, userId: u, exp, sig, nowSec: d.nowSec?.() },
      d.secret ?? posterSecret(),
    );
    if (valid) userId = u;
  }

  if (!userId) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": NO_STORE_CACHE } });
  }

  const cached = await d.readCachedPoster(userId, id).catch(() => null);
  if (isValidJpegBytes(cached)) {
    return jpegResponse(cached);
  }

  const video = kind === "gen" ? await d.resolveGenVideo(id, userId) : await d.resolveReelVideo(id, userId);
  if (!video) {
    return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": NO_STORE_CACHE } });
  }

  const inflightKey = `${userId}:${kind}:${id}`;
  let job = inFlightPoster.get(inflightKey);
  if (!job) {
    job = (async () => {
      const signedUrl = await d.signVideoUrl(video.bucket, video.filePath);
      if (!signedUrl) return null;
      const ext = video.filePath.split(".").pop()?.toLowerCase() ?? "mp4";
      const jpeg = await d.extractPoster(signedUrl, ext);
      if (!isValidJpegBytes(jpeg)) return null;
      await d.saveCachedPoster(userId, id, jpeg).catch(() => undefined);
      return jpeg;
    })();
    inFlightPoster.set(inflightKey, job);
    void job.finally(() => {
      if (inFlightPoster.get(inflightKey) === job) inFlightPoster.delete(inflightKey);
    });
  }

  const jpeg = await job;
  if (!isValidJpegBytes(jpeg)) {
    return Response.json({ error: "poster_unavailable" }, { status: 502, headers: { "Cache-Control": NO_STORE_CACHE } });
  }

  return jpegResponse(jpeg);
}
