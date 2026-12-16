import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { productionTextAccountId } from "./production-text-source";
import { z } from "zod";
import { NICHE_IDS } from "./cabinet-content";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ABOUT_MAX } from "./brief-infer";
import { SCENARIO_HOOK_MAX } from "./scenario-reels";

const input = z.object({
  accountId: productionTextAccountId,
  niche: z.enum(NICHE_IDS).nullable(),
  nicheSubtype: z.string().max(200).default(""),
  product: z.string().max(200).default(""),
  audience: z.string().max(200).default(""),
  tone: z.enum(["ty", "vy"]).default("ty"),
  notes: z.array(z.string().max(300)).max(5).default([]),
  about: z.string().max(ABOUT_MAX).default(""),
  lang: z.enum(["ru", "en"]).default("ru"),
  count: z.number().int().min(1).max(10),
  /** Перегенерировать одну историю: номер ролика и хуки остальных (чтобы не повторяться). */
  index: z.number().int().min(0).max(9).optional(),
  avoid: z.array(z.string().max(SCENARIO_HOOK_MAX * 2)).max(10).default([]),
});

export type ScenarioPreviewResult =
  | { ok: true; items: { hook: string; caption: string }[]; handle: string }
  | { ok: false; error: string; unpackRequired?: true };

/** Истории для «Сценарных роликов»: хук на видео + подпись. Без кодового слова и без «продолжения». */
export const generateScenarioPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }): Promise<ScenarioPreviewResult> => {
    // Полная распаковка обязательна для сценариев (0050). Нет миграции или сбой - не блокируем.
    const { requireUnpack, requireCabinet } =
      await import("./unpack.server");
    // Сценарии в Студии - только когда экспресс-распаковка пройдена целиком.
    const blocked =
      (await requireUnpack(context.userId, data.lang)) ??
      (await requireCabinet(context.userId, data.lang));
    if (blocked) return blocked;
    const { loadProductionTextContext, productionTextContextError } =
      await import("./production-text-context.server");
    const scoped = await loadProductionTextContext(
      context.supabase as unknown as SupabaseClient, context.userId, data, "script",
      { history: true, handle: true },
    );
    const error = productionTextContextError(scoped, data.lang);
    if (error) return { ok: false, error };
    const { unpack, handle, history, promptContext } = scoped;
    const brief = {
      niche: data.niche,
      nicheSubtype: data.nicheSubtype,
      product: data.product,
      audience: data.audience,
      tone: data.tone,
      notes: data.notes,
      about: data.about,
      lang: data.lang,
      handle,
      unpack,
      history,
      promptContext,
      productionExample: true,
    };
    try {
      const { generateScenarioItem, generateScenarioItems } = await import("./scenario-reels.server");
      if (data.index !== undefined) {
        const item = await generateScenarioItem(brief, data.index, data.avoid, Math.floor(Math.random() * 10));
        return { ok: true, items: [item], handle };
      }
      const items = await generateScenarioItems(brief, data.count);
      return { ok: true, items, handle };
    } catch (e) {
      console.error("scenario preview generation failed", e instanceof Error ? e.message : e);
      return {
        ok: false,
        error: data.lang === "en" ? "Could not write the stories. Try again." : "Не получилось написать истории. Попробуй ещё раз.",
      };
    }
  });
