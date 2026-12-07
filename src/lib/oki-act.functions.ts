import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { loadOkiActWithoutAsking } from "./oki-act.server";

export const getOkiActWithoutAsking = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ enabled: boolean }> => {
    return { enabled: await loadOkiActWithoutAsking(context.userId) };
  });

export const setOkiActWithoutAsking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ enabled: z.boolean() }).parse(data))
  .handler(async ({ data, context }): Promise<{ ok: true; enabled: boolean } | { ok: false; error: string }> => {
    const { error } = await context.supabase.rpc("set_profile_oki_act_without_asking", { p_enabled: data.enabled });
    if (error) {
      console.error("oki act setting rpc failed", error.code ?? "error");
      return { ok: false, error: "Не удалось сохранить настройку. Попробуй ещё раз." };
    }
    return { ok: true, enabled: data.enabled };
  });
