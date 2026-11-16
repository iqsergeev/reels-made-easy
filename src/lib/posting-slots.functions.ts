import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  DEFAULT_SLOT_TIMES,
  parsePostingSlots,
  planSlotChange,
  validatePostingSlots,
  type ReslotReel,
} from "./calendar-slots";

/** Сколько последних партий смотрим при переносе — как BATCH_WINDOW в кабинете. */
const BATCH_WINDOW = 50;

/**
 * Время публикации пользователя: три слота по Москве. slots = null — вернуть по умолчанию.
 * До миграции 0015 функции в базе нет — отвечаем notReady, кабинет живёт на слотах по умолчанию.
 */
export const savePostingSlots = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ slots: z.array(z.string().max(8)).length(3).nullable() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    let next: string[] | null = null;
    if (data.slots) {
      const checked = validatePostingSlots(data.slots);
      if (!checked.ok) return { ok: false as const, error: checked.error };
      next = checked.slots;
    }
    const target = next ?? [...DEFAULT_SLOT_TIMES];

    const { data: before, error: readError } = await db
      .from("profiles")
      .select("posting_slots")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) {
      console.error("posting slots read failed", readError.message);
      return { ok: false as const, error: "notReady" as const };
    }
    const previous = before?.posting_slots ? parsePostingSlots(before.posting_slots) : null;

    const { error } = await db.rpc("set_profile_posting_slots", {
      // NULL в SQL = вернуть слоты по умолчанию; сгенерированные типы не помечают аргумент как nullable.
      p_slots: next as string[],
    });
    if (error) {
      console.error("posting slots save failed", error.message);
      return { ok: false as const, error: "notReady" as const };
    }

    // Переносим будущие, ещё не отправленные ролики на новое время (день и порядок те же).
    let moved = 0;
    const { data: batches } = await db
      .from("reel_batches")
      .select("id")
      .eq("user_id", context.userId)
      .eq("status", "ready")
      .order("created_at", { ascending: false })
      .limit(BATCH_WINDOW);
    const batchIds = (batches ?? []).map((b) => b.id);
    if (batchIds.length) {
      const { data: rows, error: rowsError } = await db
        .from("reel_batch_outputs")
        .select("id, scheduled_for, publish_status")
        .in("batch_id", batchIds)
        .not("scheduled_for", "is", null);
      if (rowsError) console.error("posting slots outputs failed", rowsError.message);
      const reels: ReslotReel[] = (rows ?? []).map((r) => ({
        id: r.id,
        scheduledFor: r.scheduled_for,
        publishStatus: r.publish_status,
      }));
      const changes = planSlotChange(reels, previous, target);
      const { applyReslotChanges } = await import("./posting-slots.server");
      moved = (await applyReslotChanges(changes)).size;
    }
    return { ok: true as const, slots: target, moved };
  });
