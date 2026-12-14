import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isMissingRpc } from "./reel-batches.functions";
import { AUTOPILOT_LOCKED_RU, isAutopilotLockedError } from "./autopilot-gate";
import { cancelScheduledAutoPublish, loadAutopilotFlag, loadAutopilotUnlocked, loadTomorrowBuffer, loadAutopilotLibrary, loadUnassembledAutopilotItems, runGalleryAutopilot } from "./gallery-autopilot.server";

const langSchema = z.enum(["ru", "en"]);

const itemsSchema = z
  .array(
    z.object({
      path: z.string().min(1).max(700),
      name: z.string().min(1).max(255),
      size: z.number().int().positive(),
      contentType: z.string().min(1).max(100),
    }),
  )
  .max(24);

/** Включает или выключает автопилот в профиле. */
export const setGalleryAutopilot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ enabled: z.boolean(), lang: langSchema.optional(), planOnly: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    // Включить можно только после первых роликов и этапа оплаты.
    // Проверка стоит и здесь, и в самой функции базы (set_profile_gallery_autopilot, триггер на profiles).
    if (data.enabled && !(await loadAutopilotUnlocked(context.supabase, context.userId))) {
      return { ok: false as const, available: true as const, locked: true as const, error: AUTOPILOT_LOCKED_RU };
    }
    // Режим «только в медиаплан» (0095): флаг пишем ДО включения, чтобы ни одного отложенного поста не ушло в Zernio.
    // Не смогли записать - автопилот не включаем. Пишет сервер (service role): колонку клиент сам менять не может.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let wasPlanOnly = false;
    if (data.planOnly !== undefined || !data.enabled) {
      const cur = await supabaseAdmin
        .from("profiles")
        .select("autopilot_plan_only")
        .eq("user_id", context.userId)
        .maybeSingle();
      wasPlanOnly = (cur.data as { autopilot_plan_only?: boolean | null } | null)?.autopilot_plan_only === true;
    }
    if (data.enabled && data.planOnly !== undefined) {
      const { error: modeError } = await supabaseAdmin
        .from("profiles")
        .update({ autopilot_plan_only: data.planOnly } as never)
        .eq("user_id", context.userId);
      if (modeError) {
        console.error("autopilot plan-only save failed", modeError.message);
        return { ok: false as const, available: true as const, error: "Не удалось сохранить настройку. Попробуй ещё раз." };
      }
    }
    const { error } = await context.supabase.rpc("set_profile_gallery_autopilot", { p_enabled: data.enabled });
    if (error) {
      if (isMissingRpc(error)) return { ok: false as const, available: false as const };
      if (isAutopilotLockedError(error)) {
        return { ok: false as const, available: true as const, locked: true as const, error: AUTOPILOT_LOCKED_RU };
      }
      console.error("save gallery autopilot failed", error.message);
      return { ok: false as const, available: true as const, error: "Не удалось сохранить настройку. Попробуй ещё раз." };
    }
    if (!data.enabled) {
      try {
        // В режиме «только в медиаплан» автопилот ничего не ставил в Zernio: посты, которые человек поставил сам, не снимаем.
        if (!wasPlanOnly) await cancelScheduledAutoPublish(context.userId);
      } catch (e) {
        console.error("autopilot cancel publish failed", e instanceof Error ? e.message : e);
      }
      const buffer = await loadTomorrowBuffer(context.supabase, context.userId);
      return { ok: true as const, available: true as const, enabled: false, queued: 0, leftover: 0, pendingLeft: 0, buffer };
    }
    // Сначала возвращаем в Zernio ролики, которые уже в календаре без поста:
    // сборка может занять весь бюджет запроса и иначе постановка не успеет.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { scheduleSlottedAutopilotOutputs } = await import("./auto-schedule.server");
      // Ролики, чьё время прошло, пока автопилот был выключен, переезжают на ближайшие свободные слоты
      // по правилам медиаплана (по одному на слот, после последнего занятого), и сразу ставятся в Zernio.
      const { placeAutopilotReadyOutputs } = await import("./autopilot-refill.server");
      await placeAutopilotReadyOutputs(context.userId);
      await scheduleSlottedAutopilotOutputs({ admin: supabaseAdmin, userId: context.userId });
    } catch (e) {
      console.error("autopilot reschedule slotted failed", e instanceof Error ? e.message : e);
    }
    const items = await loadUnassembledAutopilotItems(context.supabase, context.userId);
    const result = await runGalleryAutopilot({
      db: context.supabase,
      userId: context.userId,
      items,
      lang: data.lang ?? "ru",
      resume: true,
    });
    return { ok: true as const, ...result, enabled: true };
  });

/** Дособирает незавершённые новые подложки, если автопилот включён. */
export const resumeGalleryAutopilot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ lang: langSchema.default("ru") }).parse(d))
  .handler(async ({ data, context }) => {
    const { library, usable } = await loadAutopilotLibrary(context.supabase, context.userId);
    if (!usable.length) {
      const flag = await loadAutopilotFlag(context.supabase, context.userId);
      const buffer = await loadTomorrowBuffer(context.supabase, context.userId);
      return { ok: true as const, ...flag, queued: 0, leftover: 0, pendingLeft: 0, buffer, freeBackings: 0, shortage: library.length === 0 ? 1 : 0 };
    }
    const items = usable;
    const result = await runGalleryAutopilot({
      db: context.supabase,
      userId: context.userId,
      items,
      lang: data.lang,
      resume: true,
    });
    return { ok: true as const, ...result };
  });

export { itemsSchema, langSchema };
