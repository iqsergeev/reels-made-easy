/** «Подтвердить» в «Цехе» и переключатель «Автоподтверждение» (0061). Публикации здесь нет. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingColumn } from "./reel-batches.functions";
import { parsePostingSlots } from "./calendar-slots";
import { pickFreeSlots } from "./video-cuts-calendar";

type ApproveResult = { ok: true; approvedAt: string } | { ok: false; error: "notFound" | "notReady" | "save" };

/**
 * Ролик готов: ставим approved_at. В «Куда опубликовать» не ведём и пост не создаём -
 * ролик просто появляется в «Моём контенте». Слот в медиаплане ему назначит загрузка кабинета.
 */
export const approveReel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ outputId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<ApproveResult> => {
    // Чтение под пользователем: RLS отдаёт только свои ролики.
    const { data: row, error } = await context.supabase
      .from("reel_batch_outputs")
      .select("id, batch_id")
      .eq("id", data.outputId)
      .maybeSingle();
    if (error) console.error("approve reel read failed", error.message);
    if (!row) return { ok: false, error: "notFound" };
    const { data: batch } = await context.supabase
      .from("reel_batches")
      .select("id")
      .eq("id", row.batch_id)
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!batch) return { ok: false, error: "notFound" };

    const { supabaseAdmin: rawAdmin } = await import("@/integrations/supabase/client.server");
    const supabaseAdmin = rawAdmin as unknown as SupabaseClient;
    const now = new Date().toISOString();
    const { error: upError } = await supabaseAdmin
      .from("reel_batch_outputs")
      .update({ approved_at: now })
      .eq("id", row.id)
      .is("approved_at", null);
    if (upError) {
      if (isMissingColumn(upError)) return { ok: false, error: "notReady" };
      console.error("approve reel failed", upError.message);
      return { ok: false, error: "save" };
    }
    return { ok: true, approvedAt: now };
  });

/** «Автоподтверждение»: каждый новый готовый ролик сам уходит в «Мой контент» (триггер 0061). */
export const setAutoApprove = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; enabled: boolean } | { ok: false; error: "notReady" | "save" }> => {
    const { supabaseAdmin: rawAdmin } = await import("@/integrations/supabase/client.server");
    const supabaseAdmin = rawAdmin as unknown as SupabaseClient;
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ auto_approve: data.enabled })
      .eq("user_id", context.userId);
    if (error) {
      if (isMissingColumn(error)) return { ok: false, error: "notReady" };
      console.error("set auto approve failed", error.message);
      return { ok: false, error: "save" };
    }
    return { ok: true, enabled: data.enabled };
  });

export type PlanReelsResult =
  | { ok: true; placements: { outputId: string; scheduledFor: string }[] }
  | { ok: false; error: "notFound" | "notApproved" | "past" | "full" | "save" };

/**
 * «В план» в «Медиаплане»: подтверждённые ролики без слота встают на ближайшие свободные слоты
 * (nearest) или начиная с выбранного (at). Публикации здесь нет: в сеть ролик уйдёт по «Опубликовать»
 * или автопилотом публикации. Уже стоящие на слоте ролики не двигаем.
 */
export const planReels = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        outputIds: z.array(z.string().uuid()).min(1).max(20),
        mode: z.enum(["nearest", "at"]),
        at: z.string().datetime().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<PlanReelsResult> => planReelsFor(context.userId, data));

/** То же «В план» от имени человека (кнопка в «Медиаплане» и агентный режим OKI). */
export async function planReelsFor(
  userId: string,
  data: { outputIds: string[]; mode: "nearest" | "at"; at?: string | undefined },
): Promise<PlanReelsResult> {
  const context = { userId };
  {
    const { supabaseAdmin: rawAdmin } = await import("@/integrations/supabase/client.server");
    const admin = rawAdmin as unknown as SupabaseClient;
    const { data: batches, error: batchError } = await admin
      .from("reel_batches")
      .select("id")
      .eq("user_id", context.userId)
      .eq("status", "ready");
    if (batchError) {
      console.error("plan reels batches failed", batchError.message);
      return { ok: false, error: "save" };
    }
    const batchIds = (batches ?? []).map((b) => b.id as string);
    if (!batchIds.length) return { ok: false, error: "notFound" };
    const { data: rows, error: rowsError } = await admin
      .from("reel_batch_outputs")
      .select("id, batch_id, scheduled_for, approved_at, publish_status")
      .in("id", data.outputIds);
    if (rowsError) {
      console.error("plan reels outputs failed", rowsError.message);
      return { ok: false, error: "save" };
    }
    const own = ((rows ?? []) as {
      id: string;
      batch_id: string;
      scheduled_for: string | null;
      approved_at: string | null;
      publish_status: string;
    }[]).filter((r) => batchIds.includes(r.batch_id));
    if (own.length !== data.outputIds.length) return { ok: false, error: "notFound" };
    if (own.some((r) => !r.approved_at && !r.scheduled_for)) return { ok: false, error: "notApproved" };

    const placements: { outputId: string; scheduledFor: string }[] = own
      .filter((r) => r.scheduled_for)
      .map((r) => ({ outputId: r.id, scheduledFor: r.scheduled_for! }));
    const todo = data.outputIds.filter((id) => own.find((r) => r.id === id && !r.scheduled_for));
    if (!todo.length) return { ok: true, placements };

    const now = new Date();
    let start = now;
    if (data.mode === "at") {
      const at = data.at ? new Date(data.at) : null;
      if (!at || !Number.isFinite(at.getTime()) || at.getTime() <= now.getTime()) return { ok: false, error: "past" };
      start = at;
    }
    const { data: profile } = await admin
      .from("profiles")
      .select("posting_slots")
      .eq("user_id", context.userId)
      .maybeSingle();
    const slots = parsePostingSlots((profile as { posting_slots?: unknown } | null)?.posting_slots);
    const { data: occupiedRows, error: occError } = await admin
      .from("reel_batch_outputs")
      .select("scheduled_for")
      .in("batch_id", batchIds)
      .not("scheduled_for", "is", null);
    if (occError) {
      console.error("plan reels calendar failed", occError.message);
      return { ok: false, error: "save" };
    }
    const times = pickFreeSlots({
      occupied: (occupiedRows ?? []).map((r) => r.scheduled_for as string | null),
      start,
      count: todo.length,
      slots,
      now,
    });
    if (times.length < todo.length) return { ok: false, error: "full" };
    for (let i = 0; i < todo.length; i += 1) {
      const id = todo[i]!;
      const when = times[i]!;
      const { data: written, error } = await admin
        .from("reel_batch_outputs")
        .update({ scheduled_for: when })
        .eq("id", id)
        .is("scheduled_for", null)
        .select("id, scheduled_for");
      if (error) {
        console.error("plan reels write failed", error.message);
        return { ok: false, error: "save" };
      }
      const row = (written ?? [])[0] as { id: string; scheduled_for: string } | undefined;
      if (row) placements.push({ outputId: row.id, scheduledFor: row.scheduled_for });
    }
    return { ok: true, placements };
  }
}
