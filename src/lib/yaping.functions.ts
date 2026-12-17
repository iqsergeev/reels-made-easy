import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { YapingResult } from "./yaping.server";

const PILOT_COOLDOWN_MS = 45_000;
let nextPilotAt = 0;

export const prepareYapingScript = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ lang: z.enum(["ru", "en"]) }).strict().parse(value))
  .handler(async ({ data, context }): Promise<YapingResult> => {
    if (process.env["YAPING_PILOT_ENABLED"] !== "1") return { ok: false, code: "locked" };
    const { prepareYaping } = await import("./yaping.server");
    return prepareYaping(data.lang, {
      enabled: true,
      isAdmin: async () => {
        const result = await context.supabase.from("user_features").select("is_admin")
          .eq("user_id", context.userId).maybeSingle();
        return !result.error && result.data?.is_admin === true;
      },
      readProfile: async () => {
        const result = await context.supabase.from("profiles")
          .select("niche, niche_subtype, brief_product, brief_audience, brief_tone, about")
          .eq("user_id", context.userId).maybeSingle();
        if (result.error) throw result.error;
        return result.data;
      },
      takeSlot: () => {
        const now = Date.now();
        if (now < nextPilotAt) return false;
        nextPilotAt = now + PILOT_COOLDOWN_MS;
        return true;
      },
      writeScript: async (instructions, input) => {
        const { xaiChatText } = await import("./ai-client.server");
        return xaiChatText({
          userId: context.userId,
          kind: "yaping-pilot",
          requirePaid: false,
          maxTokens: 480,
          timeoutMs: 30_000,
          messages: [
            { role: "system", content: instructions },
            { role: "user", content: input },
          ],
        });
      },
    });
  });
