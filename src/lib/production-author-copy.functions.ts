import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { imageDraftFromMemory } from "./production-author-copy";
import { productionMemorySourceSchema } from "./production-memory-source";

export const prepareImagePrompt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        source: productionMemorySourceSchema,
        brief: z.string().trim().max(4000),
        lang: z.enum(["ru", "en"]),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { loadAuthorContext } = await import("./author-context.server");
    const author = await loadAuthorContext(context.supabase, {
      userId: context.userId,
      accountId: data.source.kind === "author" ? null : data.source.accountId,
      format: "image",
      purpose: "draft",
      lang: data.lang,
    });
    const draft = author && imageDraftFromMemory(data.brief, author.facts, data.lang);
    return draft ? { ok: true as const, prompt: draft } : { ok: false as const };
  });
