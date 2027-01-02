import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { GuideContentView } from "./oki-guide-content";

export const getOkiGuideContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      slots: z.array(z.string().regex(/^\d{2}:\d{2}$/)).max(3).optional(),
    }).parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<GuideContentView | { ok: false }> => {
    try {
      const { loadGuideContent } = await import("./oki-guide-content.server");
      return await loadGuideContent(context.userId, { sign: true, slots: data.slots });
    } catch {
      return { ok: false };
    }
  });
