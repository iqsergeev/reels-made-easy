import { POSTER_BUCKET, parsePosterDataUrl } from "./reel-poster";
import {
  isYappingRecordingPath, looksLikeYappingRecording, normalizeYappingAspect, validYappingRecordingSize, yappingPosterPath,
  yappingPosterPathFromParams, yappingRecordingMime, yappingRecordingPath, YAPPING_RECORDING_BUCKET,
  YAPPING_RECORDING_MODEL, type YappingAspectRatio, type YappingRecordingMime,
} from "./yapping-recording";

type ErrorCode = "invalid" | "locked" | "limit" | "expired" | "not_uploaded" | "unavailable";
type Failure = { ok: false; error: ErrorCode };
type Saved = { ok: true; id: string; state: "ready" };
type Pending = { ok: true; state: "upload"; path: string; token: string };
type Ticket = { userId: string; mime: string; byteSize: number; finalized: boolean; createdAt: string };
type Request = { id: string; mime: YappingRecordingMime; size: number };

const fail = (error: ErrorCode): Failure => ({ ok: false, error });
const ready = (id: string): Saved => ({ ok: true, id, state: "ready" });
const decodeError = (value: string | null | undefined): ErrorCode =>
  value === "invalid" || value === "limit" || value === "expired" || value === "not_uploaded" ? value : "unavailable";
const READ_LIMIT = 4096;

export type YappingRecordingDeps = {
  allowed: (ownerId: string) => Promise<boolean>;
  reserve: (userId: string, request: Request) => Promise<string | null>;
  signedUpload: (path: string) => Promise<string | null>;
  load: (userId: string, id: string) => Promise<Ticket | null>;
  objectInfo: (path: string) => Promise<{ size: number; mime: string } | null>;
  readHeader: (path: string) => Promise<Uint8Array | null>;
  commit: (ownerId: string, id: string) => Promise<string | null>;
  setAspect?: (ownerId: string, id: string, aspect: YappingAspectRatio) => Promise<void>;
};

const real: YappingRecordingDeps = {
  allowed: async (ownerId) => {
    const [{ canUseYapingProduction }, { canRecordYapingVideo }] = await Promise.all([
      import("./yaping-entitlement.server"),
      import("./yaping-demo-limit.server"),
    ]);
    return (await canUseYapingProduction(ownerId)) || (await canRecordYapingVideo(ownerId));
  },
  reserve: async (userId, input) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("reserve_yapping_recording", {
      p_user_id: userId, p_recording_id: input.id, p_mime_type: input.mime, p_byte_size: input.size,
    });
    return error ? null : data;
  },
  signedUpload: async (path) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.storage
      .from(YAPPING_RECORDING_BUCKET).createSignedUploadUrl(path, { upsert: false });
    return error ? null : data.token;
  },
  load: async (userId, id) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("yapping_recording_uploads")
      .select("user_id,mime_type,byte_size,finalized_at,created_at").eq("id", id).eq("user_id", userId).maybeSingle();
    return error || !data ? null : {
      userId: data.user_id, mime: data.mime_type, byteSize: data.byte_size, finalized: data.finalized_at !== null, createdAt: data.created_at,
    };
  },
  objectInfo: async (path) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.storage.from(YAPPING_RECORDING_BUCKET).info(path);
    if (error || !data) return null;
    const size: unknown = data.size ?? data.metadata?.["size"];
    // Older self-hosted Storage installations may supply mimetype in metadata.
    const mime: unknown = data.contentType ?? data.metadata?.["mimetype"] ?? data.metadata?.["mimeType"];
    return typeof size === "number" && typeof mime === "string" ? { size, mime } : null;
  },
  readHeader: async (path) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.storage.from(YAPPING_RECORDING_BUCKET).createSignedUrl(path, 30);
    if (error || !data?.signedUrl) return null;
    const response = await fetch(data.signedUrl, {
      headers: { Range: "bytes=0-" + String(READ_LIMIT - 1) },
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    const reader = response.body?.getReader();
    if (!reader) return null;
    // Stop reading at the bound even if this installation ignored Range.
    const result = new Uint8Array(READ_LIMIT);
    let offset = 0;
    try {
      while (offset < result.length) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const bytes = chunk.value.subarray(0, result.length - offset);
        result.set(bytes, offset);
        offset += bytes.length;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    return result.subarray(0, offset);
  },
  commit: async (ownerId, id) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("commit_yapping_recording", { p_user_id: ownerId, p_recording_id: id });
    return error ? null : data;
  },
  setAspect: async (ownerId, id, aspect) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("generated_content")
      .update({ aspect })
      .eq("id", id)
      .eq("user_id", ownerId);
  },
};

export async function beginYappingRecording(ownerId: string, input: Request, deps = real): Promise<Saved | Pending | Failure> {
  const path = yappingRecordingPath(ownerId, input.id, input.mime);
  if (!path || !validYappingRecordingSize(input.size) || yappingRecordingMime(input.mime) !== input.mime) return fail("invalid");
  try {
    if (!(await deps.allowed(ownerId))) return fail("locked");
    const status = await deps.reserve(ownerId, input);
    if (status === "ready") return ready(input.id);
    if (status !== "upload") return fail(decodeError(status));
    const token = await deps.signedUpload(path);
    return token ? { ok: true, state: "upload", path, token } : fail("unavailable");
  } catch {
    return fail("unavailable");
  }
}

export async function finalizeYappingRecording(
  ownerId: string,
  id: string,
  deps = real,
  aspect?: YappingAspectRatio,
): Promise<Saved | Failure> {
  if (!yappingRecordingPath(ownerId, id, "video/mp4")) return fail("invalid");
  try {
    if (!(await deps.allowed(ownerId))) return fail("locked");
    const ticket = await deps.load(ownerId, id);
    if (!ticket || ticket.userId !== ownerId) return fail("invalid");
    if (ticket.finalized) return ready(id);
    if (!(Date.parse(ticket.createdAt) >= Date.now() - 4 * 60 * 60 * 1000)) return fail("expired");
    const mime = yappingRecordingMime(ticket.mime);
    if (!mime || !validYappingRecordingSize(ticket.byteSize)) return fail("invalid");
    const path = yappingRecordingPath(ownerId, id, mime)!;
    const info = await deps.objectInfo(path);
    if (!info) return fail("not_uploaded");
    if (info.size !== ticket.byteSize || yappingRecordingMime(info.mime) !== mime) return fail("invalid");
    const header = await deps.readHeader(path);
    if (!header || !looksLikeYappingRecording(header, mime)) return fail("invalid");
    const result = await deps.commit(ownerId, id);
    if (result !== "ready") return fail(decodeError(result));
    if (deps.setAspect) {
      await deps.setAspect(ownerId, id, normalizeYappingAspect(aspect)).catch(() => undefined);
    }
    return ready(id);
  } catch {
    return fail("unavailable");
  }
}

/** Allows playback in the library even after feature rollout ends or the creator's plan changes. */
async function issueRecordingReadUrls(paths: string[]) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // Same lifetime as existing private generated videos so a kept-open library remains playable.
  const { data } = await supabaseAdmin.storage.from(YAPPING_RECORDING_BUCKET).createSignedUrls(paths, 7 * 86_400);
  return data ?? [];
}

export async function signYappingRecordings(
  ownerId: string, rows: readonly { id: string; user_id?: string | undefined; file_path: string | null }[],
  sign: (paths: string[]) => Promise<readonly { path?: string | null; signedUrl?: string | null }[]> = issueRecordingReadUrls,
): Promise<Map<string, string>> {
  const paths = rows.flatMap((row) => row.user_id === ownerId && row.file_path &&
    isYappingRecordingPath(row.file_path, ownerId, row.id) ? [row.file_path] : []);
  const out = new Map<string, string>();
  if (!paths.length) return out;
  for (const item of await sign(paths)) if (item.path && item.signedUrl && paths.includes(item.path)) out.set(item.path, item.signedUrl);
  return out;
}

async function issuePosterReadUrls(paths: string[]) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.storage.from(POSTER_BUCKET).createSignedUrls(paths, 7 * 86_400);
  return data ?? [];
}

export async function signYappingPosters(
  ownerId: string,
  rows: readonly { id: string; user_id?: string | undefined; params?: unknown }[],
  sign: (paths: string[]) => Promise<readonly { path?: string | null; signedUrl?: string | null }[]> = issuePosterReadUrls,
): Promise<Map<string, string>> {
  const wanted = rows.flatMap((row) => {
    if (row.user_id !== ownerId) return [];
    const path = yappingPosterPathFromParams(row.params, ownerId, row.id);
    return path ? [{ id: row.id, path }] : [];
  });
  const out = new Map<string, string>();
  if (!wanted.length) return out;
  const paths = [...new Set(wanted.map((row) => row.path))];
  const signed = new Map<string, string>();
  for (const item of await sign(paths)) if (item.path && item.signedUrl && paths.includes(item.path)) signed.set(item.path, item.signedUrl);
  for (const row of wanted) {
    const url = signed.get(row.path);
    if (url) out.set(row.id, url);
  }
  return out;
}

export async function saveYappingPoster(ownerId: string, id: string, dataUrl: string): Promise<{ ok: true } | { ok: false }> {
  const path = yappingPosterPath(ownerId, id);
  const bytes = parsePosterDataUrl(dataUrl);
  if (!path || !bytes) return { ok: false };
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin.from("generated_content")
      .select("id,user_id,model,kind,status,params")
      .eq("id", id)
      .eq("user_id", ownerId)
      .maybeSingle();
    if (error || !row || row.model !== YAPPING_RECORDING_MODEL || row.kind !== "video" || row.status !== "ready") return { ok: false };
    const up = await supabaseAdmin.storage.from(POSTER_BUCKET)
      .upload(path, bytes, { contentType: "image/jpeg", upsert: true, cacheControl: "31536000" });
    if (up.error) return { ok: false };
    const params = row.params && typeof row.params === "object" && !Array.isArray(row.params)
      ? { ...(row.params as Record<string, unknown>), poster_path: path }
      : { poster_path: path };
    const { error: updateError } = await supabaseAdmin.from("generated_content").update({ params }).eq("id", id).eq("user_id", ownerId);
    return updateError ? { ok: false } : { ok: true };
  } catch {
    return { ok: false };
  }
}

/** Выбирает ближайший свободный слот публикации (МСК) по расписанию пользователя, не пересекаясь с занятыми. */
export function pickNextYappingSlot(
  postingSlots: readonly string[],
  occupiedIso: ReadonlySet<string>,
  now: Date = new Date(),
): string {
  const slots = postingSlots.length > 0 ? [...postingSlots].sort() : ["12:00", "16:00", "20:00"];
  const minMs = now.getTime() + 10 * 60 * 1000;
  const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;

  for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
    const dayDate = new Date(now.getTime() + MSK_OFFSET_MS + dayOffset * 86_400_000).toISOString().slice(0, 10);
    for (const slot of slots) {
      if (!/^\d{2}:\d{2}$/.test(slot)) continue;
      const candidateMs = Date.parse(`${dayDate}T${slot}:00+03:00`);
      if (!Number.isFinite(candidateMs) || candidateMs < minMs) continue;
      const iso = new Date(candidateMs).toISOString();
      if (!occupiedIso.has(iso)) return iso;
    }
  }
  return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Автоматически ставит сохранённый ролик Яппинга в ближайший свободный слот Медиаплана
 * для ежедневной автопубликации (params.mediaplan_at + params.yapping_autopublish = true).
 */
export async function autoScheduleYappingRecording(
  ownerId: string,
  recordingId: string,
  caption?: string,
): Promise<{ ok: true; scheduledFor: string } | { ok: false; error: string }> {
  try {
    const [{ supabaseAdmin }, { parsePostingSlots }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./calendar-slots"),
    ]);
    const [{ data: row, error: rowErr }, { data: profile }, { data: existing }] = await Promise.all([
      supabaseAdmin
        .from("generated_content")
        .select("id, params")
        .eq("id", recordingId)
        .eq("user_id", ownerId)
        .maybeSingle(),
      supabaseAdmin
        .from("profiles")
        .select("posting_slots")
        .eq("user_id", ownerId)
        .maybeSingle(),
      supabaseAdmin
        .from("generated_content")
        .select("params")
        .eq("user_id", ownerId)
        .eq("status", "ready")
        .order("created_at", { ascending: false })
        .limit(60),
    ]);
    if (rowErr || !row) return { ok: false, error: "Запись Яппинга не найдена." };

    const occupied = new Set<string>();
    for (const item of (existing ?? []) as { params?: Record<string, unknown> | null }[]) {
      const at = item.params?.["mediaplan_at"];
      if (typeof at === "string" && !Number.isNaN(Date.parse(at))) {
        occupied.add(new Date(at).toISOString());
      }
    }
    const postingSlots = parsePostingSlots((profile as { posting_slots?: unknown } | null)?.posting_slots);
    const scheduledFor = pickNextYappingSlot(postingSlots, occupied);

    const prevParams =
      row.params && typeof row.params === "object" && !Array.isArray(row.params)
        ? { ...(row.params as Record<string, unknown>) }
        : {};
    prevParams["mediaplan_at"] = scheduledFor;
    prevParams["yapping_autopublish"] = true;
    if (caption && caption.trim()) {
      prevParams["title"] = caption.trim().slice(0, 140);
    }

    const { error: updErr } = await supabaseAdmin
      .from("generated_content")
      .update({ params: prevParams } as never)
      .eq("id", recordingId)
      .eq("user_id", ownerId);
    if (updErr) return { ok: false, error: "Не удалось поставить ролик в расписание." };
    return { ok: true, scheduledFor };
  } catch {
    return { ok: false, error: "Не удалось поставить ролик в расписание." };
  }
}
