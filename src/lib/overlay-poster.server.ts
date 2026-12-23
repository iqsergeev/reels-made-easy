/**
 * Серверные JPEG-превью (первый кадр) для видео-подложек пользователя (user_overlays).
 * Клиент на iPhone часто не может снять кадр из HEVC .MOV: либо превью не сохраняется вовсе,
 * либо сохраняется полностью чёрный JPEG, а <video preload="metadata"> в iOS Safari не рисует кадр.
 * Поэтому кадр снимает сервер через ffmpeg, кеширует JPEG в бакете overlays (<user_id>/<id>-thumb.jpg)
 * и отдаёт same-origin по HMAC-подписанной ссылке /api/overlays/thumbnail.
 * Заодно, если у подложки не записана длительность, она определяется через ffprobe и сохраняется.
 */
import { execFile } from "node:child_process";
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile as fsWriteFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OVERLAYS_BUCKET, type UserOverlayRow } from "./overlays.server";

const execFileAsync = promisify(execFile);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_TTL_SECONDS = 7 * 86_400;
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
const NO_STORE_CACHE = "private, no-store";
/** Средняя яркость ниже этого порога считаем чёрным кадром. */
const BLACK_LUMA_THRESHOLD = 6;
const SEEK_POINTS: Array<number | null> = [0.2, 1, 2, null];

export function overlayThumbStoragePath(userId: string, overlayId: string): string {
  return `${userId}/${overlayId}-thumb.jpg`;
}

function thumbSecret(): string {
  return (
    process.env["CONTENT_DOWNLOAD_SECRET"] ||
    process.env["SUPABASE_SECRET_KEY"] ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_PUBLISHABLE_KEY"] ||
    "xreels-download-dev-secret"
  );
}

function hmacHex(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/** Same-origin ссылка на серверное превью подложки с HMAC-подписью владельца. */
export function signOverlayThumbUrl(
  params: { id: string; userId: string; ttlSeconds?: number; nowSec?: number },
  secret = thumbSecret(),
): string {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const exp = nowSec + (params.ttlSeconds ?? DEFAULT_TTL_SECONDS);
  const sig = hmacHex(`overlay-thumb:${params.id}:${params.userId}:${exp}`, secret);
  const q = new URLSearchParams({ id: params.id, u: params.userId, exp: String(exp), sig });
  return `/api/overlays/thumbnail?${q.toString()}`;
}

export function verifyOverlayThumbSignature(
  params: { id: string; userId: string; exp: string; sig: string; nowSec?: number },
  secret = thumbSecret(),
): boolean {
  const expNum = Number(params.exp);
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(expNum) || expNum <= nowSec) return false;
  if (!UUID_RE.test(params.userId) || !/^[0-9a-f]{64}$/i.test(params.sig)) return false;
  const expected = hmacHex(`overlay-thumb:${params.id}:${params.userId}:${Math.floor(expNum)}`, secret);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(params.sig, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isValidJpegBytes(bytes: Uint8Array | null | undefined): bytes is Uint8Array {
  return Boolean(bytes && bytes.length >= 200 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff);
}

/** Средняя яркость JPEG (0-255) через ffmpeg; null, если посчитать не удалось. */
export async function jpegMeanLuma(bytes: Uint8Array): Promise<number | null> {
  if (!isValidJpegBytes(bytes)) return null;
  const dir = await mkdtemp(join(tmpdir(), "xreels-ovl-luma-"));
  try {
    const p = join(dir, "in.jpg");
    await fsWriteFile(p, bytes);
    const { stdout } = await execFileAsync(
      "ffmpeg",
      ["-v", "error", "-i", p, "-vf", "scale=32:32,format=gray", "-f", "rawvideo", "-"],
      { encoding: "buffer", timeout: 8_000, maxBuffer: 1024 * 1024 },
    );
    const buf = stdout as unknown as Buffer;
    if (!buf || !buf.length) return null;
    let sum = 0;
    for (const v of buf) sum += v;
    return sum / buf.length;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function isBlackJpeg(bytes: Uint8Array): Promise<boolean> {
  const luma = await jpegMeanLuma(bytes);
  return luma !== null && luma < BLACK_LUMA_THRESHOLD;
}

async function ffmpegFrame(input: string, out: string, seek: number | null): Promise<Uint8Array | null> {
  const args = ["-y", "-loglevel", "error"];
  if (seek !== null) args.push("-ss", String(seek));
  args.push("-i", input, "-vframes", "1", "-q:v", "4", "-vf", "scale='min(480,iw)':-2", out);
  try {
    await execFileAsync("ffmpeg", args, { timeout: 20_000 });
    const raw = await readFile(out);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    return isValidJpegBytes(bytes) ? bytes : null;
  } catch {
    return null;
  }
}

export async function probeDurationSec(input: string): Promise<number | null> {
  try {
    const { stdout } = await execFileAsync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", input],
      { timeout: 15_000 },
    );
    const d = Number(String(stdout).trim());
    return Number.isFinite(d) && d > 0 ? Math.round(d * 100) / 100 : null;
  } catch {
    return null;
  }
}

export type OverlayFrameResult = { jpeg: Uint8Array | null; duration: number | null };

/** Снимает не чёрный кадр и длительность из буфера видео. */
export async function extractOverlayFrameFromBuffer(videoBytes: Uint8Array, ext = "mp4"): Promise<OverlayFrameResult> {
  if (!videoBytes.length) return { jpeg: null, duration: null };
  const dir = await mkdtemp(join(tmpdir(), "xreels-ovl-thumb-"));
  try {
    const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "mp4";
    const input = join(dir, `input.${safeExt}`);
    const out = join(dir, "thumb.jpg");
    await fsWriteFile(input, videoBytes);
    const duration = await probeDurationSec(input);
    let best: Uint8Array | null = null;
    let bestLuma = -1;
    for (const seek of SEEK_POINTS) {
      if (seek !== null && duration !== null && seek >= duration) continue;
      const frame = await ffmpegFrame(input, out, seek);
      if (!frame) continue;
      const luma = (await jpegMeanLuma(frame)) ?? 255;
      if (luma >= BLACK_LUMA_THRESHOLD) return { jpeg: frame, duration };
      if (luma > bestLuma) {
        best = frame;
        bestLuma = luma;
      }
    }
    return { jpeg: best, duration };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

async function downloadBytes(db: SupabaseClient, path: string): Promise<Uint8Array | null> {
  const { data, error } = await db.storage.from(OVERLAYS_BUCKET).download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

const inFlight = new Map<string, Promise<Uint8Array | null>>();

/**
 * Возвращает серверный JPEG подложки (из кеша или генерирует и кеширует).
 * Попутно записывает длительность, если она не сохранена.
 */
export async function ensureOverlayThumb(
  db: SupabaseClient,
  row: Pick<UserOverlayRow, "id" | "user_id" | "file_path" | "duration">,
): Promise<Uint8Array | null> {
  const key = `${row.user_id}:${row.id}`;
  const existing = inFlight.get(key);
  if (existing) return existing;
  const job = (async () => {
    const cached = await downloadBytes(db, overlayThumbStoragePath(row.user_id, row.id)).catch(() => null);
    if (isValidJpegBytes(cached)) return cached;
    const video = await downloadBytes(db, row.file_path).catch(() => null);
    if (!video || !video.length) return null;
    const ext = row.file_path.split(".").pop()?.toLowerCase() ?? "mp4";
    const { jpeg, duration } = await extractOverlayFrameFromBuffer(video, ext);
    if ((row.duration === null || row.duration === undefined) && duration !== null) {
      await db
        .from("user_overlays")
        .update({ duration })
        .eq("id", row.id)
        .eq("user_id", row.user_id)
        .is("duration", null)
        .then(() => undefined, () => undefined);
    }
    if (!isValidJpegBytes(jpeg)) return null;
    await db.storage
      .from(OVERLAYS_BUCKET)
      .upload(overlayThumbStoragePath(row.user_id, row.id), jpeg, {
        contentType: "image/jpeg",
        upsert: true,
        cacheControl: "31536000",
      })
      .catch(() => undefined);
    return jpeg;
  })();
  inFlight.set(key, job);
  void job.finally(() => {
    if (inFlight.get(key) === job) inFlight.delete(key);
  }).catch(() => undefined);
  return job;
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

/** GET /api/overlays/thumbnail?id=&u=&exp=&sig= */
export async function handleOverlayThumbnail(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const u = url.searchParams.get("u") ?? "";
  if (!UUID_RE.test(id)) {
    return Response.json({ error: "bad_request" }, { status: 400, headers: { "Cache-Control": NO_STORE_CACHE } });
  }
  const valid = verifyOverlayThumbSignature({
    id,
    userId: u,
    exp: url.searchParams.get("exp") ?? "",
    sig: url.searchParams.get("sig") ?? "",
  });
  if (!valid) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": NO_STORE_CACHE } });
  }
  const db = await admin();
  const { data: row } = await db
    .from("user_overlays")
    .select("id, user_id, file_path, duration")
    .eq("id", id)
    .eq("user_id", u)
    .is("deleted_at", null)
    .maybeSingle();
  if (!row) {
    return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": NO_STORE_CACHE } });
  }
  const jpeg = await ensureOverlayThumb(db, row as UserOverlayRow).catch(() => null);
  if (!isValidJpegBytes(jpeg)) {
    return Response.json({ error: "thumbnail_unavailable" }, { status: 502, headers: { "Cache-Control": NO_STORE_CACHE } });
  }
  return jpegResponse(jpeg);
}

/**
 * Для списка подложек: если длительность не записана, определяет её через ffprobe и сохраняет.
 * Возвращает обновлённые строки.
 */
export async function backfillOverlayDurations(db: SupabaseClient, rows: UserOverlayRow[]): Promise<UserOverlayRow[]> {
  const missing = rows.filter((r) => r.duration === null || r.duration === undefined || Number(r.duration) <= 0);
  if (!missing.length) return rows;
  const found = new Map<string, number>();
  await Promise.all(
    missing.slice(0, 12).map(async (row) => {
      try {
        const signed = await db.storage.from(OVERLAYS_BUCKET).createSignedUrl(row.file_path, 120);
        let duration: number | null = null;
        if (signed.data?.signedUrl) duration = await probeDurationSec(signed.data.signedUrl);
        if (duration === null) {
          const bytes = await downloadBytes(db, row.file_path);
          if (bytes) {
            const dir = await mkdtemp(join(tmpdir(), "xreels-ovl-dur-"));
            try {
              const p = join(dir, "input.bin");
              await fsWriteFile(p, bytes);
              duration = await probeDurationSec(p);
            } finally {
              await rm(dir, { recursive: true, force: true }).catch(() => undefined);
            }
          }
        }
        if (duration !== null) {
          found.set(row.id, duration);
          await db
            .from("user_overlays")
            .update({ duration })
            .eq("id", row.id)
            .eq("user_id", row.user_id)
            .is("duration", null);
        }
      } catch {
        // длительность не критична для списка
      }
    }),
  );
  return rows.map((r) => (found.has(r.id) ? { ...r, duration: found.get(r.id)! } : r));
}
