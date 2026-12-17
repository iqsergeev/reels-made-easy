import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkshopDraftRow } from "./workshop-drafts";

type Style = "simple" | "scenario";
const preparing = new Map<string, Promise<unknown>>();

/** The existing UUID primary key also makes a committed request replayable, with no migration. */
export function workshopRequestIds(userId: string, style: Style, requestId: string, paths: readonly string[], native = false) {
  return paths.map((path) => {
    const hex = createHash("sha256").update(JSON.stringify([userId, style, requestId, path, ...(native ? ["native-v1"] : [])])).digest("hex");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  });
}

/** Collapse two simultaneous requests in this process before making any provider call. */
export function prepareWorkshopRequest<T>(ids: readonly string[] | null, prepare: () => Promise<T>): Promise<T> {
  if (!ids) return prepare();
  const key = ids.join(":");
  const running = preparing.get(key) as Promise<T> | undefined;
  if (running) return running;
  const next = prepare().finally(() => {
    if (preparing.get(key) === next) preparing.delete(key);
  });
  preparing.set(key, next);
  return next;
}

export async function readWorkshopRequest(
  db: SupabaseClient, userId: string, ids: readonly string[], columns: string, style: Style,
): Promise<{ ready: WorkshopDraftRow[] } | { empty: true } | { error: true }> {
  const { data, error } = await db.from("workshop_drafts").select(columns)
    .eq("user_id", userId).eq("reel_style", style).in("id", [...ids]);
  if (error) return { error: true };
  const rows = (data ?? []) as unknown as WorkshopDraftRow[];
  if (!rows.length) return { empty: true };
  const keyed = new Map(rows.map((row) => [row.id, row]));
  if (keyed.size !== ids.length || ids.some((id) => !keyed.has(id))) return { error: true };
  return { ready: ids.map((id) => keyed.get(id)!) };
}
