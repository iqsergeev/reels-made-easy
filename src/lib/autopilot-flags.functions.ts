import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isMissingColumn } from "./reel-batches.functions";
import { DEFAULT_AUTOPILOT_FLAGS, type AutopilotFlags } from "./autopilot-flags";

export const getAutopilotFlags = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AutopilotFlags> => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("autopilot_accept_backings, autopilot_auto_publish")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) {
      if (!isMissingColumn(error)) console.error("autopilot flags read failed", error.message);
      return { ...DEFAULT_AUTOPILOT_FLAGS };
    }
    const row = data as { autopilot_accept_backings?: boolean; autopilot_auto_publish?: boolean } | null;
    return {
      acceptBackings: row?.['autopilot_accept_backings'] === true,
      autoPublish: row?.['autopilot_auto_publish'] === true,
    };
  });

export const setAutopilotFlags = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        acceptBackings: z.boolean().optional(),
        autoPublish: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean } & AutopilotFlags> => {
    const patch: Record<string, boolean> = {};
    if (data.acceptBackings !== undefined) patch['autopilot_accept_backings'] = data.acceptBackings;
    if (data.autoPublish !== undefined) patch['autopilot_auto_publish'] = data.autoPublish;
    if (!Object.keys(patch).length) {
      return { ok: true, ...DEFAULT_AUTOPILOT_FLAGS };
    }
    // У роли authenticated на profiles только SELECT: запись идёт с сервера (service role) и только в строку этого человека.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("profiles").update(patch as never).eq("user_id", context.userId);
    if (error) {
      if (!isMissingColumn(error)) console.error("autopilot flags save failed", error.message);
      return { ok: false, acceptBackings: data.acceptBackings === true, autoPublish: data.autoPublish === true };
    }
    const { data: row } = await context.supabase
      .from("profiles")
      .select("autopilot_accept_backings, autopilot_auto_publish")
      .eq("user_id", context.userId)
      .maybeSingle();
    const next = row as { autopilot_accept_backings?: boolean; autopilot_auto_publish?: boolean } | null;
    return {
      ok: true,
      acceptBackings: next?.['autopilot_accept_backings'] === true,
      autoPublish: next?.['autopilot_auto_publish'] === true,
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
