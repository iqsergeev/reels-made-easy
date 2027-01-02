import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const getOkiAnalysisState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/) }).strict())
  .handler(async ({ data, context }): Promise<{ analyzed: boolean; username: string | null }> => {
    const { loadStoredChatAnalysis } = await import("./oki-analysis-state.server");
    const found = await loadStoredChatAnalysis(context.userId, {
      id: data.accountId,
      platform: "instagram",
    });
    return { analyzed: Boolean(found), username: found?.username ?? null };
  });
