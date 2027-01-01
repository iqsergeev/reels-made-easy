/**
 * Same-origin скачивание файлов «Моего контента» (/api/content/download).
 * Проверяет сессию (Bearer JWT) или серверную HMAC-подпись с владельцем, забирает файл
 * на сервере из хранилища и стримит с Content-Disposition: attachment, не раскрывая
 * сторонние домены хранилища в адресной строке браузера.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { authorizeOkiVoiceRequest } from "./oki-voice.server";
import { GENERATED_BUCKET } from "./content-generation.server";
import { YAPPING_RECORDING_BUCKET, YAPPING_RECORDING_MODEL } from "./yapping-recording";

const READY_REEL_BUCKET = "reel-ready-videos";
const DEFAULT_TTL_SECONDS = 7 * 86_400;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DownloadKind = "gen" | "reel";

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m",
  н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch",
  ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

function downloadSecret(): string {
  return (
    process.env["CONTENT_DOWNLOAD_SECRET"] ||
    process.env["SUPABASE_SECRET_KEY"] ||
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_PUBLISHABLE_KEY"] ||
    "xreels-download-dev-secret"
  );
}

function hmacHex(payload: string, secret = downloadSecret()): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

/** Строит same-origin ссылку /api/content/download с серверной HMAC-подписью владельца. */
export function signContentDownloadUrl(
  params: { kind: DownloadKind; id: string; userId: string; ttlSeconds?: number; nowSec?: number | undefined },
  secret = downloadSecret(),
): string {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  const exp = nowSec + (params.ttlSeconds ?? DEFAULT_TTL_SECONDS);
  const payload = `${params.kind}:${params.id}:${params.userId}:${exp}`;
  const sig = hmacHex(payload, secret);
  const q = new URLSearchParams({
    kind: params.kind,
    id: params.id,
    u: params.userId,
    exp: String(exp),
    sig,
  });
  return `/api/content/download?${q.toString()}`;
}

/** Проверяет HMAC-подпись и срок действия ссылки /api/content/download. */
export function verifyContentDownloadSignature(
  params: { kind: DownloadKind; id: string; userId: string; exp: string; sig: string; nowSec?: number | undefined },
  secret = downloadSecret(),
): boolean {
  const expNum = Number(params.exp);
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(expNum) || expNum <= nowSec) return false;
  if (!params.userId || !params.sig || !/^[0-9a-f]{64}$/i.test(params.sig)) return false;
  const expected = hmacHex(`${params.kind}:${params.id}:${params.userId}:${Math.floor(expNum)}`, secret);
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(params.sig, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Безопасное ASCII-имя файла для Content-Disposition: xreels-<slug>.<ext>. */
export function safeDownloadFilename(rawName: string | null | undefined, ext: string, fallback = "media"): string {
  const cleanExt = ext.replace(/^\.+/, "").replace(/[^a-z0-9]/gi, "").toLowerCase() || "bin";
  const slug = (rawName ?? "")
    .toLowerCase()
    .split("")
    .map((ch) => TRANSLIT[ch] ?? ch)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
  return `xreels-${slug || fallback}.${cleanExt}`;
}

/** Определяет корректный MIME-тип и расширение файла. */
export function inferMimeAndExt(
  filePath: string,
  itemKind: string,
  upstreamContentType?: string | null,
): { contentType: string; ext: string } {
  const lowerPath = filePath.toLowerCase();
  if (lowerPath.endsWith(".mp4")) return { contentType: "video/mp4", ext: "mp4" };
  if (lowerPath.endsWith(".webm")) return { contentType: "video/webm", ext: "webm" };
  if (lowerPath.endsWith(".mov")) return { contentType: "video/quicktime", ext: "mov" };
  if (lowerPath.endsWith(".png")) return { contentType: "image/png", ext: "png" };
  if (lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")) return { contentType: "image/jpeg", ext: "jpg" };
  if (lowerPath.endsWith(".webp")) return { contentType: "image/webp", ext: "webp" };

  const ct = (upstreamContentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (ct === "video/webm") return { contentType: "video/webm", ext: "webm" };
  if (ct === "video/mp4") return { contentType: "video/mp4", ext: "mp4" };
  if (ct === "image/png") return { contentType: "image/png", ext: "png" };
  if (ct === "image/jpeg") return { contentType: "image/jpeg", ext: "jpg" };
  if (ct === "image/webp") return { contentType: "image/webp", ext: "webp" };

  if (itemKind === "image") return { contentType: "image/png", ext: "png" };
  return { contentType: "video/mp4", ext: "mp4" };
}

export type ResolvedDownloadFile = {
  bucket: string;
  filePath: string;
  itemKind: string;
  title: string | null;
};

export type ContentDownloadDeps = {
  authorizeBearer: (request: Request) => Promise<{ ok: true; userId: string } | { ok: false; status: number; error: string }>;
  resolveGen: (id: string, userId: string) => Promise<ResolvedDownloadFile | null>;
  resolveReel: (id: string, userId: string) => Promise<ResolvedDownloadFile | null>;
  fetchStorageFile: (bucket: string, filePath: string) => Promise<Response | null>;
  secret?: string;
  nowSec?: () => number;
};

async function createRealDeps(): Promise<ContentDownloadDeps> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    authorizeBearer: authorizeOkiVoiceRequest,
    resolveGen: async (id, userId) => {
      const { data, error } = await supabaseAdmin
        .from("generated_content")
        .select("id, user_id, kind, model, prompt, file_path")
        .eq("id", id)
        .eq("user_id", userId)
        .maybeSingle();
      if (error || !data) return null;
      const row = data as { kind: string; model: string; prompt: string | null; file_path: string | null };
      if (!row.file_path) return null;
      const bucket = row.model === YAPPING_RECORDING_MODEL ? YAPPING_RECORDING_BUCKET : GENERATED_BUCKET;
      return { bucket, filePath: row.file_path, itemKind: row.kind, title: row.prompt };
    },
    resolveReel: async (id, userId) => {
      const { data, error } = await supabaseAdmin
        .from("reel_batch_outputs")
        .select("id, object_path, hook_text, reel_batches!inner(user_id)")
        .eq("id", id)
        .maybeSingle();
      if (error || !data) return null;
      const row = data as unknown as {
        object_path: string | null;
        hook_text: string | null;
        reel_batches: { user_id: string } | { user_id: string }[] | null;
      };
      const batchOwner = Array.isArray(row.reel_batches) ? row.reel_batches[0]?.user_id : row.reel_batches?.user_id;
      if (!row.object_path || batchOwner !== userId) return null;
      return { bucket: READY_REEL_BUCKET, filePath: row.object_path, itemKind: "video", title: row.hook_text };
    },
    fetchStorageFile: async (bucket, filePath) => {
      const { data, error } = await supabaseAdmin.storage.from(bucket).createSignedUrl(filePath, 120);
      if (error || !data?.signedUrl) return null;
      const upstream = await fetch(data.signedUrl);
      return upstream.ok ? upstream : null;
    },
  };
}

/** Обработчик GET /api/content/download. */
export async function handleContentDownload(request: Request, deps?: ContentDownloadDeps): Promise<Response> {
  const url = new URL(request.url);
  const kind = url.searchParams.get("kind");
  const id = url.searchParams.get("id") ?? "";
  if ((kind !== "gen" && kind !== "reel") || !UUID_RE.test(id)) {
    return Response.json({ error: "bad_request" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }

  const d = deps ?? (await createRealDeps());
  let userId: string | null = null;

  const authHeader = request.headers.get("authorization") ?? request.headers.get("Authorization") ?? "";
  if (authHeader.startsWith("Bearer ")) {
    const auth = await d.authorizeBearer(request);
    if (!auth.ok) {
      return Response.json({ error: auth.error }, { status: auth.status, headers: { "Cache-Control": "private, no-store" } });
    }
    userId = auth.userId;
  } else {
    const u = url.searchParams.get("u") ?? "";
    const exp = url.searchParams.get("exp") ?? "";
    const sig = url.searchParams.get("sig") ?? "";
    const valid = verifyContentDownloadSignature(
      { kind, id, userId: u, exp, sig, nowSec: d.nowSec?.() },
      d.secret ?? downloadSecret(),
    );
    if (valid) userId = u;
  }

  if (!userId) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  }

  const file = kind === "gen" ? await d.resolveGen(id, userId) : await d.resolveReel(id, userId);
  if (!file) {
    return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const upstream = await d.fetchStorageFile(file.bucket, file.filePath);
  if (!upstream) {
    return Response.json({ error: "file_unavailable" }, { status: 502, headers: { "Cache-Control": "private, no-store" } });
  }

  const { contentType, ext } = inferMimeAndExt(file.filePath, file.itemKind, upstream.headers.get("content-type"));
  const fallbackName = file.itemKind === "image" ? "image" : "video";
  const filename = safeDownloadFilename(file.title, ext, fallbackName);
  const headers = new Headers({
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);

  // XR-GROWTH-013: скачивание результата - шаг воронки, один раз на пользователя. Ошибка учёта не мешает скачать.
  if (!deps) {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabaseAdmin as any).rpc("funnel_record_event", { p_uid: userId, p_event: "download", p_tool: kind, p_test: false });
    } catch {
      // учёт необязателен
    }
  }

  // XR-META-019: скачанный ролик клиент часто сам загружает в Instagram. Старые файлы воркера
  // хранятся с compressorname и moov/udta, поэтому перед отдачей убираем служебные метаданные
  // без перекодирования. Большие файлы и любые ошибки - отдаём как есть, потоком.
  const upstreamLength = Number(contentLength ?? "");
  if (
    file.itemKind === "image" &&
    /image\/(jpeg|png|webp)/i.test(contentType) &&
    Number.isFinite(upstreamLength) &&
    upstreamLength > 0 &&
    upstreamLength <= DOWNLOAD_STRIP_MAX_BYTES
  ) {
    try {
      const bytes = new Uint8Array(await upstream.arrayBuffer());
      const { stripImageMetadataBytes } = await import("./image-metadata-strip");
      const clean = stripImageMetadataBytes(bytes, "content-download:" + kind);
      headers.set("Content-Length", String(clean.byteLength));
      return new Response(clean as BodyInit, { status: 200, headers });
    } catch {
      return Response.json(
        { error: "file_unavailable" },
        { status: 502, headers: { "Cache-Control": "private, no-store" } },
      );
    }
  }
  if (
    file.itemKind !== "image" &&
    /video\/mp4|video\/quicktime/i.test(contentType) &&
    Number.isFinite(upstreamLength) &&
    upstreamLength > 0 &&
    upstreamLength <= DOWNLOAD_STRIP_MAX_BYTES
  ) {
    try {
      const bytes = new Uint8Array(await upstream.arrayBuffer());
      const { stripVideoMetadataBytes } = await import("./video-metadata-strip.server");
      const clean = stripVideoMetadataBytes(bytes, "content-download:" + kind);
      headers.set("Content-Length", String(clean.byteLength));
      return new Response(clean as BodyInit, { status: 200, headers });
    } catch {
      return Response.json({ error: "file_unavailable" }, { status: 502, headers: { "Cache-Control": "private, no-store" } });
    }
  }

  return new Response(upstream.body, { status: 200, headers });
}

const DOWNLOAD_STRIP_MAX_BYTES = 120 * 1024 * 1024;
