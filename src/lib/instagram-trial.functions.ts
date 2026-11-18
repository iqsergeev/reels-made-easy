import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  INSTAGRAM_REELS_MODES,
  TRIAL_GRADUATIONS,
  type InstagramReelsSetting,
} from "./instagram-trial";
import { isMissingColumn, isMissingRpc } from "./reel-batches.functions";

/** Режим Reels в Instagram по умолчанию: основная лента или пробный ролик. */
export const getInstagramReelsMode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ setting: InstagramReelsSetting; editable: boolean }> => {
    const { loadReelsSetting } = await import("./instagram-trial.server");
    return loadReelsSetting(context.supabase, context.userId);
  });

/** Сохраняет режим через set_profile_instagram_reels_mode (прямые UPDATE на profiles закрыты). */
export const saveInstagramReelsMode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ mode: z.enum(INSTAGRAM_REELS_MODES), graduation: z.enum(TRIAL_GRADUATIONS) })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { error } = await context.supabase.rpc("set_profile_instagram_reels_mode", {
      p_mode: data.mode,
      p_graduation: data.graduation,
    });
    if (error) {
      console.error(
        isMissingRpc(error) || isMissingColumn(error)
          ? "instagram reels mode: migration 0034 missing"
          : "instagram reels mode save failed",
        error.message,
      );
      return { ok: false };
    }
    return { ok: true };
  });
