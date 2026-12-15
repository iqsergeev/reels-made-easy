import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { OkiTextChatMode } from "./ai-models";

export const getOkiTextMode = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<OkiTextChatMode> => {
    const { okiTextMode } = await import("./oki-text-mode.server");
    return okiTextMode();
  });
