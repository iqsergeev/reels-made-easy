import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { YapingResult } from "./yaping.server";
import { YAPING_PRESETS } from "./yaping-presets";

export const prepareYapingScript = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ lang: z.enum(["ru", "en"]), preset: z.enum(YAPING_PRESETS).optional() }).strict().parse(value))
  .handler(async ({ data, context }): Promise<YapingResult> => {
    const planEnabled = process.env["YAPING_ENABLED"] === "1";
    const pilotEnabled = process.env["YAPING_PILOT_ENABLED"] === "1";
    const [{ prepareYaping, takeGenerationSlot }, { readYapingDemoQuota, recordDemoYappingScenario }] = await Promise.all([
      import("./yaping.server"),
      import("./yaping-demo-limit.server"),
    ]);
    const quota = await readYapingDemoQuota(context.userId);
    return prepareYaping(data.lang, {
      enabled: true,
      canUse: async () => true,
      checkDemoLimit: async () => quota.unlimited || quota.allowed,
      onSuccess: async () => {
        if (!quota.unlimited) {
          await recordDemoYappingScenario(context.userId, "yaping-single");
        }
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
          kind: planEnabled || !pilotEnabled ? "yaping" : "yaping-pilot",
          requirePaid: false,
          maxTokens: 480,
          timeoutMs: 30_000,
          messages: [
            { role: "system", content: instructions },
            { role: "user", content: input },
          ],
        });
      },
    }, data.preset ?? "default");
  });
