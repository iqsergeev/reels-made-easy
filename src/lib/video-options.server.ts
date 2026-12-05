/** Выбор режима и музыки по роликам (миграция 0060, video_options): чтение для публикации и автопостановки. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingColumn } from "./reel-batches.functions";
import { parseVideoOptions, type VideoOptions } from "./video-mode";

type OutRow = { id: string; batch_id: string; sequence?: number | null };

/**
 * Свой выбор каждого ролика: video_options самого ролика, иначе выбор его заготовки в партии
 * (reel_batch_assets идут по порядку, как sequence ролика - так же берутся кодовые слова).
 * Нет колонки или нет выбора - null: действуют значения аккаунта.
 */
export async function loadVideoOptions(
  db: SupabaseClient,
  rows: readonly OutRow[],
): Promise<Map<string, VideoOptions | null>> {
  const result = new Map<string, VideoOptions | null>();
  for (const r of rows) result.set(r.id, null);
  if (!rows.length) return result;
  const ids = rows.map((r) => r.id);
  const batchIds = [...new Set(rows.map((r) => r.batch_id))];
  const [outs, assets] = await Promise.all([
    db
      .from("reel_batch_outputs")
      .select("id, video_options" as never)
      .in("id", ids),
    db
      .from("reel_batch_assets")
      .select("batch_id, video_options" as never)
      .in("batch_id", batchIds)
      .order("created_at")
      .order("id"),
  ]);
  if (outs.error && !isMissingColumn(outs.error))
    console.error("video options load failed", outs.error.message);
  if (assets.error && !isMissingColumn(assets.error))
    console.error("video options assets load failed", assets.error.message);
  const own = new Map(
    ((outs.data ?? []) as unknown as { id: string; video_options: unknown }[]).map((o) => [
      o.id,
      parseVideoOptions(o.video_options),
    ]),
  );
  const byBatch = new Map<string, (VideoOptions | null)[]>();
  for (const a of (assets.data ?? []) as unknown as {
    batch_id: string;
    video_options: unknown;
  }[]) {
    const list = byBatch.get(a.batch_id) ?? [];
    list.push(parseVideoOptions(a.video_options));
    byBatch.set(a.batch_id, list);
  }
  for (const r of rows) {
    const fromAsset = byBatch.get(r.batch_id)?.[(r.sequence ?? 1) - 1] ?? null;
    const mine = own.get(r.id) ?? null;
    // Выбор на готовом ролике перекрывает выбор партии поле за полем.
    result.set(r.id, mine || fromAsset ? { ...(fromAsset ?? {}), ...(mine ?? {}) } : null);
  }
  return result;
}
