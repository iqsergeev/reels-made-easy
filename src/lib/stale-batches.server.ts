/**
 * Сборка, которую воркер взял и не закрыл (упал, перезапущен), не должна висеть «в монтаже» вечно.
 * Через WORKSHOP_PROCESSING_STALE_MS после взятия в работу (reel_batches.processing_started_at, 0082)
 * такая партия помечается сбоем: заготовки «Цеха» вернутся с пометкой, а у ролика появится «Собрать заново».
 * Только обычные партии «Цеха» (standard): охватные и нарезка живут по своим правилам.
 * Воркер не трогаем: если он всё же вернётся, complete_reel_batch закрытую партию не примет.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { WORKSHOP_PROCESSING_STALE_MS } from "./workshop-resume";

/** Возвращает, сколько партий помечено сбоем. До миграции 0082 колонки нет - тихо 0. Ошибки не бросает. */
export async function failStaleBatches(userId: string, nowMs: number = Date.now()): Promise<number> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cutoff = new Date(nowMs - WORKSHOP_PROCESSING_STALE_MS).toISOString();
    const { data, error } = await (supabaseAdmin as unknown as SupabaseClient)
      .from("reel_batches")
      .update({ status: "failed" })
      .eq("user_id", userId)
      .eq("status", "processing")
      .eq("kind", "standard")
      .lt("processing_started_at", cutoff)
      .select("id");
    if (error) {
      if (!/processing_started_at|column .* does not exist/i.test(error.message ?? "")) {
        console.error("stale batches fail failed", error.message);
      }
      return 0;
    }
    const n = data?.length ?? 0;
    if (n) console.error(`stale batches marked failed: ${n}`);
    return n;
  } catch (e) {
    console.error("stale batches fail failed", e instanceof Error ? e.message : e);
    return 0;
  }
}
