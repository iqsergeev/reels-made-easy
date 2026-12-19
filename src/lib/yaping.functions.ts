import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { YapingResult } from "./yaping.server";

export const prepareYapingScript = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ lang: z.enum(["ru", "en"]) }).strict().parse(value))
  .handler(async ({ data, context }): Promise<YapingResult> => {
    const planEnabled = process.env["YAPING_ENABLED"] === "1";
    const pilotEnabled = process.env["YAPING_PILOT_ENABLED"] === "1";
    if (!planEnabled && !pilotEnabled) return { ok: false, code: "locked" };
    const { prepareYaping, takeGenerationSlot } = await import("./yaping.server");
    return prepareYaping(data.lang, {
      enabled: true,
      canUse: async () => {
        const { canUseYapingProduction } = await import("./yaping-entitlement.server");
        return canUseYapingProduction(context.userId);
      },
      readProfile: async () => {
        const result = await context.supabase.from("profiles")
          .select("niche, niche_subtype, brief_product, brief_audience, brief_tone, about")
          .eq("user_id", context.userId).maybeSingle();
        if (result.error) throw result.error;
        return result.data;
      },
      takeSlot: () => takeGenerationSlot(context.userId),
      releaseSlot: () => takeGenerationSlot.release(context.userId),
      writeScript: async (instructions, input) => {
        const { xaiChatText } = await import("./ai-client.server");
        return xaiChatText({
          userId: context.userId,
          kind: planEnabled ? "yaping" : "yaping-pilot",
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
