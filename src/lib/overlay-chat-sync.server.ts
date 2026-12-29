/**
 * Видео, которые пользователь прикрепил в чате OKI как подложку, попадают в общую галерею подложек.
 * Удалённые раньше подложки не возвращаем. Автопилот не запускаем.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { CHAT_BACKING_DIR } from "./podlozhka-project";
import { REACH_SOURCE_BUCKET } from "./reach-section";
import {
  buildOverlayStoragePath,
  canUploadOverlay,
  isAllowedOverlayMime,
  OVERLAY_MAX_FILE_BYTES,
  OVERLAYS_BUCKET,
  resolveUserOverlayTier,
} from "./overlays.server";

const checked = new Map<string, number>();

export function chatBackingsMissingFromOverlays<T extends { file_name: string; file_size: number | null }>(
  drafts: readonly T[],
  overlays: readonly { file_name: string; file_size: number | null }[],
): T[] {
  const names = new Set(overlays.map((o) => o.file_name));
  const sizes = new Set(overlays.map((o) => Number(o.file_size)).filter((n) => n > 0));
  const out: T[] = [];
  for (const d of drafts) {
    const size = Number(d.file_size);
    if (!d.file_name || names.has(d.file_name) || sizes.has(size)) continue;
    names.add(d.file_name);
    if (size > 0) sizes.add(size);
    out.push(d);
  }
  return out;
}

export async function importChatBackingsToOverlays(db: SupabaseClient, userId: string): Promise<number> {
  const last = checked.get(userId);
  if (last && Date.now() - last < 60_000) return 0;
  checked.set(userId, Date.now());
  const { data: drafts } = await db
    .from("workshop_drafts")
    .select("object_path, file_name, file_size, content_type")
    .eq("user_id", userId)
    .like("object_path", `${userId}/${CHAT_BACKING_DIR}/%`)
    .order("created_at", { ascending: false })
    .limit(40);
  const list = (drafts ?? []) as { object_path: string; file_name: string; file_size: number; content_type: string }[];
  if (!list.length) return 0;
  const { data: overlays, error } = await db
    .from("user_overlays")
    .select("file_name, file_size, deleted_at")
    .eq("user_id", userId)
    .limit(1000);
  if (error) return 0;
  const all = (overlays ?? []) as { file_name: string; file_size: number | null; deleted_at: string | null }[];
  const missing = chatBackingsMissingFromOverlays(list, all)
    .filter((d) => isAllowedOverlayMime(d.content_type) && Number(d.file_size) > 0 && Number(d.file_size) <= OVERLAY_MAX_FILE_BYTES)
    .slice(0, 3);
  if (!missing.length) return 0;
  const tier = await resolveUserOverlayTier(db, userId);
  let active = all.filter((o) => !o.deleted_at).length;
  let added = 0;
  for (const d of missing) {
    if (!canUploadOverlay({ tier, activeUploadsCount: active }).ok) break;
    const id = crypto.randomUUID();
    const target = buildOverlayStoragePath(userId, id, d.file_name);
    const copied = await db.storage.from(REACH_SOURCE_BUCKET).copy(d.object_path, target, { destinationBucket: OVERLAYS_BUCKET });
    if (copied.error) continue;
    const { error: insErr } = await db.from("user_overlays").insert({
      id,
      user_id: userId,
      file_path: target,
      file_name: d.file_name.slice(0, 200),
      file_size: d.file_size,
      content_type: d.content_type,
    });
    if (insErr) {
      await db.storage.from(OVERLAYS_BUCKET).remove([target]).catch(() => undefined);
      break;
    }
    active += 1;
    added += 1;
  }
  return added;
}
