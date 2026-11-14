import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { DESKTOP_BATCH_LIMIT } from "./upload-limits";
import { CODE_WORD_MAX, finalizeHooks, normalizeCodeWord, templateHooks } from "./hook-text";

const nicheEnum = z.enum(["expert", "beauty", "realty", "auto", "fitness", "food"]);

const input = z.object({
  niche: nicheEnum.nullable(),
  codeWord: z.string().max(CODE_WORD_MAX * 2),
  product: z.string().max(200).default(""),
  audience: z.string().max(200).default(""),
  tone: z.enum(["ty", "vy"]).default("ty"),
  notes: z.array(z.string().max(300)).max(5).default([]),
  lang: z.enum(["ru", "en"]).default("ru"),
  count: z.number().int().min(1).max(DESKTOP_BATCH_LIMIT),
});

/** Хуки для предпросмотра перед сборкой: через AI gateway, при сбое — заготовки ниши.
 *  В каждом хуке есть кодовое слово. */
export const generateHookPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data }) => {
    const codeWord = normalizeCodeWord(data.codeWord);
    const opts = {
      niche: data.niche,
      codeWord,
      count: data.count,
      lang: data.lang,
      tone: data.tone,
    };
    try {
      const { generateBriefHooks } = await import("./niche-hooks.server");
      const raw = await generateBriefHooks({ ...data, codeWord }, data.count);
      return { hooks: finalizeHooks(raw, opts), codeWord, source: "ai" as const };
    } catch (e) {
      console.error(
        "hook preview generation failed, using templates",
        e instanceof Error ? e.message : e,
      );
      return {
        hooks: templateHooks(data.niche, codeWord, data.count, data.lang, data.tone),
        codeWord,
        source: "templates" as const,
      };
    }
  });

/** Сохраняет кодовое слово в профиле, чтобы следующие партии брали его же. */
export const saveCodeWord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ codeWord: z.string().max(CODE_WORD_MAX * 2) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("set_profile_code_word", {
      p_code_word: normalizeCodeWord(data.codeWord),
    });
    if (error) console.error("save code word failed", error.message);
    return { ok: !error };
  });
