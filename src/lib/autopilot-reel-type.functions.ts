import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUTOPILOT_REEL_TYPES, type AutopilotReelType } from "./autopilot-reel-type";
import { isMissingColumn, isMissingRpc } from "./reel-batches.functions";

/** Какие ролики собирает автопилот: простые, сценарные или по очереди. */
export const getAutopilotReelType = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ type: AutopilotReelType; editable: boolean }> => {
    const { loadAutopilotReelType } = await import("./autopilot-reel-type.server");
    const state = await loadAutopilotReelType(context.supabase, context.userId);
    return { type: state.type, editable: state.editable };
  });

/** Сохраняет выбор через set_profile_autopilot_reel_type (прямые UPDATE на profiles закрыты). */
export const saveAutopilotReelType = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ type: z.enum(AUTOPILOT_REEL_TYPES) }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { error } = await context.supabase.rpc("set_profile_autopilot_reel_type", {
      p_type: data.type,
    });
    if (error) {
      console.error(
        isMissingRpc(error) || isMissingColumn(error)
          ? "autopilot reel type: migration 0041 missing"
          : "autopilot reel type save failed",
        error.message,
      );
      return { ok: false };
    }
    return { ok: true };
  });
