/** Следующее задание для чата на сайте: тот же выбор шага, что у бота, по состоянию аккаунта. */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { NextStepId } from "./next-step";

export type ChatNextStep = { id: NextStepId; text: string } | null;

export const getChatNextStep = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ChatNextStep> => {
    const { loadAccountFacts } = await import("./next-step.server");
    const { nextStep } = await import("./next-step");
    const facts = await loadAccountFacts(context.userId);
    if (!facts) return null;
    const step = nextStep(facts);
    return { id: step.id, text: step.text };
  });
