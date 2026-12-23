import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { YappingDraft } from "./yapping-drafts";
import type { GenerateOkiYappingResult } from "./yapping-drafts.server";

const aspectSchema = z.enum(["9:16", "16:9"]);

const draftItemSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    scriptText: z.string().trim().min(1).max(4000),
    durationSec: z.number().int().min(10).max(240).optional(),
    aspectRatio: aspectSchema.default("9:16"),
  })
  .strict();

export const generateOkiYappingScenarios = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        count: z.union([z.literal(1), z.literal(3)]),
        aspectRatio: aspectSchema,
        topicMode: z.enum(["niche", "custom"]),
        customTopic: z.string().max(400).optional(),
        lang: z.enum(["ru", "en"]).optional(),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<GenerateOkiYappingResult> => {
    const mod = await import("./yapping-drafts.server");
    return mod.generateOkiYappingScenariosForUser(context.userId, data);
  });

export const listYappingDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<YappingDraft[]> => {
    const mod = await import("./yapping-drafts.server");
    return mod.listYappingDraftsForUser(context.userId);
  });

export const saveYappingDrafts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        items: z.array(draftItemSchema).min(1).max(10),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }): Promise<YappingDraft[]> => {
    const mod = await import("./yapping-drafts.server");
    return mod.saveYappingDraftsForUser(context.userId, data.items);
  });

export const markYappingDraftRecorded = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).strict().parse(input))
  .handler(async ({ context, data }): Promise<YappingDraft | null> => {
    const mod = await import("./yapping-drafts.server");
    return mod.markYappingDraftRecordedForUser(context.userId, data.id);
  });

export const deleteYappingDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).strict().parse(input))
  .handler(async ({ context, data }): Promise<{ ok: boolean }> => {
    const mod = await import("./yapping-drafts.server");
    const ok = await mod.deleteYappingDraftForUser(context.userId, data.id);
    return { ok };
  });
