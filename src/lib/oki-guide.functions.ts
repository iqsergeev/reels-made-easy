/** Серверные функции гайда OKI «С чего начать». */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { GUIDE_STEPS } from "./oki-guide";
import type { GuideInput, GuideViewResult } from "./oki-guide.server";

const stepEnum = z.enum(GUIDE_STEPS);

const actSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("status") }),
  z.object({ op: z.literal("start") }),
  z.object({ op: z.literal("message"), text: z.string().min(1).max(2000) }),
  z.object({ op: z.literal("confirm"), id: z.string().min(1).max(120) }),
  z.object({ op: z.literal("cancel_pending"), id: z.string().max(120).optional() }),
  z.object({ op: z.literal("skip"), step: stepEnum }),
  z.object({ op: z.literal("select_step"), step: stepEnum }),
  z.object({ op: z.literal("refresh_facts") }),
  z.object({ op: z.literal("backings_uploaded") }),
  z.object({
    op: z.literal("save_autopilot"),
    slots: z.array(z.string().max(8)).length(3),
    publish: z.boolean(),
      manual: z.boolean().optional(),
  }),
  z.object({ op: z.literal("finish") }),
  z.object({ op: z.literal("reset") }),
  z.object({ op: z.literal("mark_auto_opened") }),
]);

export const getOkiGuideStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<GuideViewResult> => {
    const { realGuideDeps, runGuide } = await import("./oki-guide.server");
    return runGuide(context.userId, { op: "status" }, realGuideDeps(context.supabase as never));
  });

export const okiGuideAct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => actSchema.parse(d))
  .handler(async ({ data, context }): Promise<GuideViewResult> => {
    const { realGuideDeps, runGuide } = await import("./oki-guide.server");
    return runGuide(context.userId, data as GuideInput, realGuideDeps(context.supabase as never));
  });
