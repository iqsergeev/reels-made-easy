/** «Подтвердить» в «Цехе» и переключатель «Автоподтверждение» (0061). Публикации здесь нет. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingColumn } from "./reel-batches.functions";

type ApproveResult = { ok: true; approvedAt: string } | { ok: false; error: "notFound" | "notReady" | "save" };

/**
 * Ролик готов: ставим approved_at. В «Куда опубликовать» не ведём и пост не создаём -
 * ролик просто появляется в «Библиотеке». Слот в медиаплане ему назначит загрузка кабинета.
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

/** «Автоподтверждение»: каждый новый готовый ролик сам уходит в «Библиотеку» (триггер 0061). */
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
