import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CODE_WORD_MAX, finalizeHooks, normalizeCodeWord, templateHooks } from "./hook-text";
import { applyCodeWords } from "./code-words";
import { ABOUT_MAX } from "./brief-infer";

const nicheEnum = z.enum(["expert", "beauty", "realty", "auto", "fitness", "food"]);

const input = z.object({
  niche: nicheEnum.nullable(),
  codeWord: z.string().max(CODE_WORD_MAX * 2),
  product: z.string().max(200).default(""),
  audience: z.string().max(200).default(""),
  tone: z.enum(["ty", "vy"]).default("ty"),
  notes: z.array(z.string().max(300)).max(5).default([]),
  about: z.string().max(ABOUT_MAX).default(""),
  /** Режим «своё слово на каждый ролик»: слово для каждой подложки по порядку. */
  codeWords: z.array(z.string().max(CODE_WORD_MAX * 2)).max(10).optional(),
  lang: z.enum(["ru", "en"]).default("ru"),
  count: z.number().int().min(1).max(10),
});

/** Хуки для предпросмотра перед сборкой: через AI gateway, при сбое — заготовки ниши.
 *  В каждом хуке есть кодовое слово: общее или своё у каждой подложки (codeWords). */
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
    const words = data.codeWords?.map((w) => (w.trim() ? normalizeCodeWord(w) : codeWord));
    const perReel = (hooks: string[]) => applyCodeWords(hooks, codeWord, words, data.lang, data.tone);
    try {
      const { generateBriefHooks } = await import("./niche-hooks.server");
      const raw = await generateBriefHooks({ ...data, codeWord }, data.count);
      return { hooks: perReel(finalizeHooks(raw, opts)), codeWord, source: "ai" as const };
    } catch (e) {
      console.error(
        "hook preview generation failed, using templates",
        e instanceof Error ? e.message : e,
      );
      return {
        hooks: perReel(templateHooks(data.niche, codeWord, data.count, data.lang, data.tone)),
        codeWord,
        source: "templates" as const,
      };
    }
  });

/** Сохраняет кодовое слово «на все» и режим (одно на все / своё на каждый ролик) в профиле,
 *  чтобы следующие партии брали их же. Режим хранится с миграции 0013. */
export const saveCodeWord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        codeWord: z.string().max(CODE_WORD_MAX * 2).optional(),
        mode: z.enum(["single", "per_reel"]).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    let ok = true;
    if (data.codeWord !== undefined && data.codeWord.trim()) {
      const { error } = await context.supabase.rpc("set_profile_code_word", {
        p_code_word: normalizeCodeWord(data.codeWord),
      });
      if (error) console.error("save code word failed", error.message);
      ok &&= !error;
    }
    if (data.mode) {
      const { error } = await context.supabase.rpc("set_profile_code_word_mode", { p_mode: data.mode });
      if (error) console.error("save code word mode failed", error.message);
      ok &&= !error;
    }
    return { ok };
  });
