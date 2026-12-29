/**
 * «Мои аватары»: хранение паспортов персонажей (таблицы user_avatars и user_avatar_files).
 * Только сервер (service_role), каждый запрос ограничен user_id.
 *
 * Для MCP: resolveAvatarFileRef(userId, fileId) и getUserAvatar(userId, avatarId)
 * возвращают стабильный storage:// адрес, который принимает runCreateGeneration.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAT_ATTACH_BUCKET, storageRef } from "./chat-attachment-parse";
import {
  USER_AVATAR_LIMITS,
  cleanAvatarText,
  isOwnAvatarPath,
  type UserAvatar,
  type UserAvatarFile,
  type UserAvatarFileKind,
} from "./user-avatars";

const SIGN_TTL = 60 * 60 * 24;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type AvatarRow = {
  id: string;
  user_id: string;
  name: string;
  description: string;
  traits: string;
  created_at: string;
  updated_at: string;
};
type FileRow = {
  id: string;
  avatar_id: string;
  user_id: string;
  kind: UserAvatarFileKind;
  path: string;
  name: string;
  position: number;
};

async function admin(): Promise<SupabaseClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as SupabaseClient;
}

async function signPaths(db: SupabaseClient, paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!paths.length) return out;
  const { data } = await db.storage
    .from(CHAT_ATTACH_BUCKET)
    .createSignedUrls([...new Set(paths)], SIGN_TTL);
  for (const s of data ?? []) if (s.path && s.signedUrl) out.set(s.path, s.signedUrl);
  return out;
}

function toFile(r: FileRow, urls: Map<string, string>): UserAvatarFile {
  return {
    id: r.id,
    kind: r.kind,
    name: r.name,
    ref: storageRef(r.path),
    url: urls.get(r.path) ?? null,
  };
}

async function hydrate(
  db: SupabaseClient,
  userId: string,
  rows: AvatarRow[],
): Promise<UserAvatar[]> {
  if (!rows.length) return [];
  const { data, error } = await db
    .from("user_avatar_files")
    .select("id, avatar_id, user_id, kind, path, name, position")
    .eq("user_id", userId)
    .in(
      "avatar_id",
      rows.map((r) => r.id),
    )
    .order("position", { ascending: true });
  if (error) throw new Error("avatar files read failed");
  const files = (data ?? []) as FileRow[];
  const urls = await signPaths(
    db,
    files.map((f) => f.path),
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description ?? "",
    traits: r.traits ?? "",
    files: files.filter((f) => f.avatar_id === r.id).map((f) => toFile(f, urls)),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

const AVATAR_COLS = "id, user_id, name, description, traits, created_at, updated_at";

export async function listUserAvatars(userId: string): Promise<UserAvatar[]> {
  const db = await admin();
  const { data, error } = await db
    .from("user_avatars")
    .select(AVATAR_COLS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(USER_AVATAR_LIMITS.avatars);
  if (error) throw new Error("avatars read failed");
  return hydrate(db, userId, (data ?? []) as AvatarRow[]);
}

export async function getUserAvatar(userId: string, avatarId: string): Promise<UserAvatar | null> {
  if (!UUID_RE.test(avatarId)) return null;
  const db = await admin();
  const { data, error } = await db
    .from("user_avatars")
    .select(AVATAR_COLS)
    .eq("user_id", userId)
    .eq("id", avatarId)
    .maybeSingle();
  if (error || !data) return null;
  return (await hydrate(db, userId, [data as AvatarRow]))[0] ?? null;
}

/** Файл аватара по его ID. Чужой или неизвестный ID - null. */
export async function resolveAvatarFileRef(
  userId: string,
  fileId: string,
): Promise<{
  id: string;
  avatarId: string;
  kind: UserAvatarFileKind;
  ref: string;
  path: string;
} | null> {
  if (!UUID_RE.test(fileId)) return null;
  const db = await admin();
  const { data, error } = await db
    .from("user_avatar_files")
    .select("id, avatar_id, user_id, kind, path, name, position")
    .eq("user_id", userId)
    .eq("id", fileId)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as FileRow;
  if (!isOwnAvatarPath(r.path, userId)) return null;
  return { id: r.id, avatarId: r.avatar_id, kind: r.kind, ref: storageRef(r.path), path: r.path };
}

export type SaveAvatarFileInput = {
  id?: string | undefined;
  kind: UserAvatarFileKind;
  path: string;
  name?: string | undefined;
};
export type SaveAvatarInput = {
  id?: string | undefined;
  name: string;
  description?: string | undefined;
  traits?: string | undefined;
  files: SaveAvatarFileInput[];
};

export type SaveAvatarResult =
  | { ok: true; avatar: UserAvatar }
  | { ok: false; error: "name" | "files" | "limit" | "not_found" | "failed" };

export async function saveUserAvatar(
  userId: string,
  input: SaveAvatarInput,
): Promise<SaveAvatarResult> {
  const name = cleanAvatarText(input.name, USER_AVATAR_LIMITS.name);
  if (!name) return { ok: false, error: "name" };
  const description = cleanAvatarText(input.description, USER_AVATAR_LIMITS.description);
  const traits = cleanAvatarText(input.traits, USER_AVATAR_LIMITS.traits);

  const seen = new Set<string>();
  const counts: Record<UserAvatarFileKind, number> = { image: 0, video: 0, audio: 0 };
  const files: SaveAvatarFileInput[] = [];
  for (const f of input.files) {
    if (!isOwnAvatarPath(f.path, userId)) return { ok: false, error: "files" };
    if (seen.has(f.path)) continue;
    seen.add(f.path);
    counts[f.kind] += 1;
    if (counts[f.kind] > USER_AVATAR_LIMITS[f.kind]) return { ok: false, error: "files" };
    files.push(f);
  }

  const db = await admin();
  // Файлы должны реально лежать в хранилище пользователя.
  if (files.length) {
    const urls = await signPaths(
      db,
      files.map((f) => f.path),
    );
    if (files.some((f) => !urls.has(f.path))) return { ok: false, error: "files" };
  }

  let avatarId = input.id;
  if (avatarId) {
    const { data, error } = await db
      .from("user_avatars")
      .update({ name, description, traits, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", avatarId)
      .select("id")
      .maybeSingle();
    if (error) return { ok: false, error: "failed" };
    if (!data) return { ok: false, error: "not_found" };
  } else {
    const { count } = await db
      .from("user_avatars")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);
    if ((count ?? 0) >= USER_AVATAR_LIMITS.avatars) return { ok: false, error: "limit" };
    const { data, error } = await db
      .from("user_avatars")
      .insert({ user_id: userId, name, description, traits })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: "failed" };
    avatarId = (data as { id: string }).id;
  }

  // ID уже сохранённых файлов не меняются при редактировании.
  const { data: existingData, error: existingError } = await db
    .from("user_avatar_files")
    .select("id, path")
    .eq("user_id", userId)
    .eq("avatar_id", avatarId);
  if (existingError) return { ok: false, error: "failed" };
  const existing = new Map(
    ((existingData ?? []) as { id: string; path: string }[]).map((r) => [r.path, r.id]),
  );
  const removed = [...existing.entries()].filter(([p]) => !seen.has(p)).map(([, id]) => id);
  if (removed.length) {
    const { error } = await db
      .from("user_avatar_files")
      .delete()
      .eq("user_id", userId)
      .in("id", removed);
    if (error) return { ok: false, error: "failed" };
  }
  const inserts: Record<string, unknown>[] = [];
  for (const [position, f] of files.entries()) {
    const fileName = cleanAvatarText(f.name, 120) || (f.path.split("/").pop() ?? "");
    const id = existing.get(f.path);
    if (id) {
      const { error } = await db
        .from("user_avatar_files")
        .update({ position, kind: f.kind })
        .eq("user_id", userId)
        .eq("id", id);
      if (error) return { ok: false, error: "failed" };
    } else {
      inserts.push({
        avatar_id: avatarId,
        user_id: userId,
        kind: f.kind,
        path: f.path,
        name: fileName,
        position,
      });
    }
  }
  if (inserts.length) {
    const { error } = await db.from("user_avatar_files").insert(inserts);
    if (error) return { ok: false, error: "failed" };
  }
  const avatar = await getUserAvatar(userId, avatarId);
  return avatar ? { ok: true, avatar } : { ok: false, error: "failed" };
}

export async function deleteUserAvatar(userId: string, avatarId: string): Promise<boolean> {
  const db = await admin();
  const { data, error } = await db
    .from("user_avatars")
    .delete()
    .eq("user_id", userId)
    .eq("id", avatarId)
    .select("id");
  return !error && Boolean(data?.length);
}

/**
 * Копия готовой генерации из «Моего контента» в хранилище вложений,
 * чтобы паспорт не зависел от удаления исходной генерации.
 */
export async function copyGeneratedToAvatarFile(
  userId: string,
  contentId: string,
): Promise<{ kind: UserAvatarFileKind; path: string; name: string; url: string | null } | null> {
  const db = await admin();
  const { data } = await db
    .from("generated_content")
    .select("id, kind, status, file_path")
    .eq("user_id", userId)
    .eq("id", contentId)
    .maybeSingle();
  const row = data as { kind: string; status: string; file_path: string | null } | null;
  if (!row || row.status !== "ready" || !row.file_path || !isOwnAvatarPath(row.file_path, userId))
    return null;
  const kind: UserAvatarFileKind | null =
    row.kind === "image" ? "image" : row.kind === "video" || row.kind === "avatar" ? "video" : null;
  if (!kind) return null;
  const ext =
    (row.file_path.split(".").pop() ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") ||
    (kind === "image" ? "png" : "mp4");
  const path = userId + "/avatars/" + contentId + "." + ext;
  const bucket = db.storage.from(CHAT_ATTACH_BUCKET);
  let urls = await signPaths(db, [path]);
  if (!urls.has(path)) {
    const { data: blob, error } = await db.storage
      .from("generated-content")
      .download(row.file_path);
    if (error || !blob) return null;
    const mime =
      ext === "mp4"
        ? "video/mp4"
        : ext === "mov"
          ? "video/quicktime"
          : ext === "webp"
            ? "image/webp"
            : ext === "jpg" || ext === "jpeg"
              ? "image/jpeg"
              : "image/png";
    const up = await bucket.upload(path, new Uint8Array(await blob.arrayBuffer()), {
      contentType: mime,
      upsert: true,
    });
    if (up.error) return null;
    urls = await signPaths(db, [path]);
  }
  return { kind, path, name: contentId.slice(0, 8) + "." + ext, url: urls.get(path) ?? null };
}
