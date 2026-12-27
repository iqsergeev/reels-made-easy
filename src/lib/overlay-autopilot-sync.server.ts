/**
 * Подложки из раздела «Подложки» (user_overlays) - это запас автопилота.
 * Автопилот собирает ролики только из user_backings (бакет reel-source-videos),
 * поэтому каждую загруженную подложку копируем туда один раз: иначе счётчик
 * «Подложек осталось N» не видит новые видео и жёлтая плашка не уходит.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { REACH_SOURCE_BUCKET, safeFileName } from "./reach-section";
import { OVERLAYS_BUCKET } from "./overlays.server";
import { rememberBackings, type BackingInput } from "./user-backings.server";

/** Папка копий подложек для автопилота (внутри своей папки пользователя). */
export const OVERLAY_BACKING_DIR = "overlays";

export function overlayBackingPath(userId: string, overlayId: string, fileName: string): string {
  return `${userId}/${OVERLAY_BACKING_DIR}/${overlayId}-${safeFileName(fileName || "video.mp4")}`;
}

type OverlaySyncRow = {
  id: string;
  file_path: string;
  file_name: string | null;
  file_size: number | null;
  content_type: string | null;
};

/** Какие подложки ещё не скопированы в библиотеку автопилота. */
export function overlaysMissingFromBackings(
  userId: string,
  overlays: readonly OverlaySyncRow[],
  backingPaths: ReadonlySet<string>,
): OverlaySyncRow[] {
  return overlays.filter(
    (o) =>
      (o.content_type ?? "").startsWith("video/") &&
      !backingPaths.has(overlayBackingPath(userId, o.id, o.file_name ?? "video.mp4")),
  );
}

const SYNC_THROTTLE_MS = 5 * 60_000;
const lastFullSyncAt = new Map<string, number>();

export function resetOverlaySyncThrottle(): void {
  lastFullSyncAt.clear();
}

/** Копирует новые подложки в user_backings. Возвращает, сколько добавлено. Ошибки не бросает. */
export async function syncOverlaysToAutopilot(userId: string, overlayIds?: readonly string[]): Promise<number> {
  const isFullSync = !overlayIds?.length;
  const now = Date.now();
  if (isFullSync) {
    const prev = lastFullSyncAt.get(userId);
    if (prev !== undefined && now - prev < SYNC_THROTTLE_MS) return 0;
  }
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as SupabaseClient;
    let q = db
      .from("user_overlays")
      .select("id, file_path, file_name, file_size, content_type")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(200);
    if (overlayIds?.length) q = q.in("id", [...overlayIds]);
    const { data: overlays, error } = await q;
    if (error) return 0;
    if (isFullSync) lastFullSyncAt.set(userId, now);
    if (!overlays?.length) return 0;
    const { data: existing } = await db
      .from("user_backings")
      .select("object_path")
      .eq("user_id", userId)
      .like("object_path", `${userId}/${OVERLAY_BACKING_DIR}/%`);
    const have = new Set(((existing ?? []) as { object_path: string }[]).map((r) => r.object_path));
    const missing = overlaysMissingFromBackings(userId, overlays as OverlaySyncRow[], have);
    const added: BackingInput[] = [];
    for (const o of missing) {
      const file = await db.storage.from(OVERLAYS_BUCKET).download(o.file_path);
      if (file.error || !file.data) continue;
      const path = overlayBackingPath(userId, o.id, o.file_name ?? "video.mp4");
      const contentType = o.content_type || "video/mp4";
      const up = await db.storage.from(REACH_SOURCE_BUCKET).upload(path, file.data, { contentType, upsert: true });
      if (up.error) {
        console.error("overlay autopilot copy failed", up.error.message);
        continue;
      }
      added.push({ path, name: o.file_name || "video.mp4", size: o.file_size ?? file.data.size, contentType });
    }
    if (!added.length) return 0;
    const ok = await rememberBackings(db as never, userId, added);
    return ok ? added.length : 0;
  } catch (e) {
    console.error("overlay autopilot sync failed", e instanceof Error ? e.message : e);
    return 0;
  }
}
