import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isMissingColumn } from "./reel-batches.functions";
import { DEFAULT_AUTOPILOT_FLAGS, type AutopilotFlags } from "./autopilot-flags";
import { DEFAULT_AUTOPILOT_PUBLISH, type AutopilotPublishState } from "./autopilot-publish";

export const getAutopilotFlags = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AutopilotFlags> => {
    const first = await context.supabase
      .from("profiles")
      .select("autopilot_accept_backings, autopilot_auto_publish, autopilot_generate_cover")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!first.error) {
      const row = first.data as {
        autopilot_accept_backings?: boolean;
        autopilot_auto_publish?: boolean;
        autopilot_generate_cover?: boolean;
      } | null;
      return {
        acceptBackings: row?.['autopilot_accept_backings'] === true,
        autoPublish: row?.['autopilot_auto_publish'] === true,
        generateCover: row?.['autopilot_generate_cover'] === true,
      };
    }
    if (isMissingColumn(first.error)) {
      const fallback = await context.supabase
        .from("profiles")
        .select("autopilot_accept_backings, autopilot_auto_publish")
        .eq("user_id", context.userId)
        .maybeSingle();
      if (fallback.error) {
        if (!isMissingColumn(fallback.error)) console.error("autopilot flags read failed", fallback.error.message);
        return { ...DEFAULT_AUTOPILOT_FLAGS };
      }
      const row = fallback.data as { autopilot_accept_backings?: boolean; autopilot_auto_publish?: boolean } | null;
      return {
        acceptBackings: row?.['autopilot_accept_backings'] === true,
        autoPublish: row?.['autopilot_auto_publish'] === true,
        generateCover: false,
      };
    }
    console.error("autopilot flags read failed", first.error.message);
    return { ...DEFAULT_AUTOPILOT_FLAGS };
  });

export const setAutopilotFlags = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        acceptBackings: z.boolean().optional(),
        autoPublish: z.boolean().optional(),
        generateCover: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean } & AutopilotFlags> => {
    const patch: Record<string, boolean> = {};
    if (data.acceptBackings !== undefined) patch['autopilot_accept_backings'] = data.acceptBackings;
    if (data.autoPublish !== undefined) patch['autopilot_auto_publish'] = data.autoPublish;
    if (data.generateCover !== undefined) patch['autopilot_generate_cover'] = data.generateCover;
    if (!Object.keys(patch).length) {
      return { ok: true, ...DEFAULT_AUTOPILOT_FLAGS };
    }
    // У роли authenticated на profiles только SELECT: запись идёт с сервера (service role) и только в строку этого человека.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("profiles").update(patch as never).eq("user_id", context.userId);
    if (error) {
      if (!isMissingColumn(error)) console.error("autopilot flags save failed", error.message);
      return {
        ok: false,
        acceptBackings: data.acceptBackings === true,
        autoPublish: data.autoPublish === true,
        generateCover: data.generateCover === true,
      };
    }
    const readBack = await context.supabase
      .from("profiles")
      .select("autopilot_accept_backings, autopilot_auto_publish, autopilot_generate_cover")
      .eq("user_id", context.userId)
      .maybeSingle();
    const next = readBack.data as {
      autopilot_accept_backings?: boolean;
      autopilot_auto_publish?: boolean;
      autopilot_generate_cover?: boolean;
    } | null;
    return {
      ok: true,
      acceptBackings: next?.['autopilot_accept_backings'] === true,
      autoPublish: next?.['autopilot_auto_publish'] === true,
      generateCover: next?.['autopilot_generate_cover'] === true,
    };
  });

/** Режим «только в медиаплан» (0095): автопилот не публикует, только ставит ролики в медиаплан. Нет колонки - выключен. */
export const getAutopilotPlanOnly = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ planOnly: boolean }> => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("autopilot_plan_only")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) {
      if (!isMissingColumn(error)) console.error("autopilot plan-only read failed", error.message);
      return { planOnly: false };
    }
    return { planOnly: (data as { autopilot_plan_only?: boolean | null } | null)?.autopilot_plan_only === true };
  });

/** «Публиковать сам» (1.470): тумблер и чего не хватает для автопубликации. Ошибка - выключено. */
export const getAutopilotPublish = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AutopilotPublishState> => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("autopilot_auto_publish")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) {
      if (!isMissingColumn(error)) console.error("autopilot publish read failed", error.message);
      return { ...DEFAULT_AUTOPILOT_PUBLISH };
    }
    const publish = (data as { autopilot_auto_publish?: boolean | null } | null)?.autopilot_auto_publish === true;
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { loadAutopilotPublishReadiness } = await import("./autopilot-publish.server");
      return { publish, missing: await loadAutopilotPublishReadiness(supabaseAdmin as never, context.userId) };
    } catch (e) {
      console.error("autopilot publish readiness failed", e instanceof Error ? e.message : "error");
      return { publish, missing: null };
    }
  });

/**
 * Включает или выключает «Публиковать сам». Включение: если автопилот включён, ролики, что уже стоят в медиаплане
 * на будущих слотах, уходят в отложенную публикацию (своим ключом). Выключение: новых постов нет, посты,
 * которые поставил автопилот, снимаются (ручные не трогаем).
 */
export const setAutopilotPublish = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ publish: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean } & AutopilotPublishState> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ autopilot_auto_publish: data.publish } as never)
      .eq("user_id", context.userId);
    if (error) {
      if (!isMissingColumn(error)) console.error("autopilot publish save failed", error.message);
      return { ok: false, publish: !data.publish, missing: null };
    }
    const { loadAutopilotPublishReadiness } = await import("./autopilot-publish.server");
    let missing: AutopilotPublishState["missing"] = null;
    try {
      missing = await loadAutopilotPublishReadiness(supabaseAdmin as never, context.userId);
    } catch (e) {
      console.error("autopilot publish readiness failed", e instanceof Error ? e.message : "error");
    }
    try {
      if (data.publish) {
        if (!missing) {
          const { placeAutopilotReadyOutputs } = await import("./autopilot-refill.server");
          const { scheduleSlottedAutopilotOutputs } = await import("./auto-schedule.server");
          await placeAutopilotReadyOutputs(context.userId);
          await scheduleSlottedAutopilotOutputs({ admin: supabaseAdmin as never, userId: context.userId });
        }
      } else {
        const { cancelScheduledAutoPublish } = await import("./gallery-autopilot.server");
        await cancelScheduledAutoPublish(context.userId);
      }
    } catch (e) {
      console.error("autopilot publish apply failed", e instanceof Error ? e.message : "error");
    }
    return { ok: true, publish: data.publish, missing };
  });
