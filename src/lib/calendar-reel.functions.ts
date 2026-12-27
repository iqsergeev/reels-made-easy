/** Удаление готового ролика из «Календаря». */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { calendarDeleteBlock } from "./calendar-reel-delete";

const READY_BUCKET = "reel-ready-videos";

/**
 * Удаляет ролик: строку reel_batch_outputs и файл в хранилище.
 * Владение проверяем чтением под RLS пользователя; удаляет service_role
 * (у пользователя на outputs только SELECT). Ролик в очереди Instagram не трогаем.
 */
export const deleteCalendarReel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ outputId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("reel_batch_outputs")
      .select("id, object_path, publish_status")
      .eq("id", data.outputId)
      .maybeSingle();
    if (error) console.error("calendar delete read failed", error.message);
    if (!row) return { ok: false as const, error: "notFound" as const };
    const block = calendarDeleteBlock(row.publish_status);
    if (block) return { ok: false as const, error: block };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: removed, error: deleteError } = await supabaseAdmin
      .from("reel_batch_outputs")
      .delete()
      .eq("id", row.id)
      .neq("publish_status", "scheduled")
      .select("id");
    if (deleteError) {
      console.error("calendar delete failed", deleteError.message);
      return { ok: false as const, error: "delete" as const };
    }
    if (!removed?.length) return { ok: false as const, error: "scheduled" as const };
    // Клип из «Нарезки видео» (0042): файл остаётся в нарезке, убираем только из календаря.
    const { data: cutClip } = await supabaseAdmin
      .from("video_cut_clips")
      .select("id")
      .eq("object_path", row.object_path)
      .maybeSingle();
    if (cutClip) return { ok: true as const };
    const { error: storageError } = await supabaseAdmin.storage
      .from(READY_BUCKET)
      .remove([row.object_path]);
    if (storageError) console.error("calendar delete file failed", storageError.message);
    return { ok: true as const };
  });

/**
 * Переносит ролик в «Медиаплане» на другую дату/время (drag-and-drop по дням или кнопки переноса).
 * Уже опубликованные или стоящие в очереди соцсети ролики не трогаем.
 */
export const rescheduleCalendarReel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        outputId: z.string().uuid(),
        scheduledFor: z.string().datetime({ offset: true }),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("reel_batch_outputs")
      .select("id")
      .eq("id", data.outputId)
      .maybeSingle();
    if (error) console.error("calendar reschedule read failed", error.message);
    if (!row) return { ok: false as const, error: "notFound" as const };
    const { rescheduleReelOutput } = await import("./reel-reschedule.server");
    return rescheduleReelOutput({
      userId: context.userId,
      outputId: row.id,
      scheduledFor: data.scheduledFor,
    });
  });

/** «Убрать из плана» (1.673): отменяет отложенную публикацию и снимает ролик с медиаплана, файл остаётся в «Моём контенте». */
export const unscheduleCalendarReel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ outputId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { unscheduleReelForUser } = await import("./reel-unschedule.server");
    return unscheduleReelForUser(context.userId, data.outputId);
  });
