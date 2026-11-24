import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { AUDIO_ID_RE } from "./instagram-music";
import {
  AUTOPILOT_MUSIC_MODES,
  type AutopilotMusicSetting,
} from "./autopilot-music";
import { isMissingColumn, isMissingRpc } from "./reel-batches.functions";

/** Музыка автопилота: тренды / свой трек / без музыки. */
export const getAutopilotMusic = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ setting: AutopilotMusicSetting; editable: boolean }> => {
    const { loadAutopilotMusic } = await import("./autopilot-music.server");
    return loadAutopilotMusic(context.supabase, context.userId);
  });

/** Сохраняет режим через set_profile_autopilot_music (прямые UPDATE на profiles закрыты). */
export const saveAutopilotMusic = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        mode: z.enum(AUTOPILOT_MUSIC_MODES),
        keepVideoSound: z.boolean(),
        track: z
          .object({
            audioId: z.string().regex(AUDIO_ID_RE),
            title: z.string().max(200),
            artist: z.string().max(200),
          })
          .nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { error } = await context.supabase.rpc("set_profile_autopilot_music", {
      p_mode: data.mode,
      p_keep_video_sound: data.keepVideoSound,
      // The database accepts null here; generated types mark the argument as required.
      p_audio_id: (data.track?.audioId ?? null) as string,
      // The database accepts null here; generated types mark the argument as required.
      p_title: (data.track?.title ?? null) as string,
      // The database accepts null here; generated types mark the argument as required.
      p_artist: (data.track?.artist ?? null) as string,
    });
    if (error) {
      console.error(
        isMissingRpc(error) || isMissingColumn(error)
          ? "autopilot music: migration 0037 missing"
          : "autopilot music save failed",
        error.message,
      );
      return { ok: false };
    }
    return { ok: true };
  });
