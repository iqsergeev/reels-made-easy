/**
 * Серверная функция генерации 3 вариантов заголовков для «Видео с подложкой» в чате OKI
 * на базе библиотеки успешных хуков (oki-overlay-hooks.ts).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildOverlayHooksPrompt, filterAndNormalizeOverlayHooks } from "./oki-overlay-hooks";

const overlayHooksSchema = z.object({
  request: z.string().max(500).default(""),
  feedback: z.string().max(300).optional(),
  exclude: z.array(z.string().max(160)).max(12).optional(),
  lang: z.enum(["ru", "en"]).default("ru"),
  delivery: z.enum(["niche", "anecdote", "thought"]).optional(),
});

export const generatePodlozhkaHooks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => overlayHooksSchema.parse(d))
  .handler(async ({ data, context }): Promise<{ ok: true; hooks: string[]; source: "ai" | "library" }> => {
    const userId = (context as { userId: string }).userId;
    let rawHooks: string[] = [];
    let source: "ai" | "library" = "library";
    try {
      const { callAiModelText } = await import("./ai-model-call.server");
      const { SMART_FAST } = await import("./ai-models");
      const { instructions: baseInstructions, input: baseInput } = buildOverlayHooksPrompt({
        request: data.request,
        lang: data.lang,
        feedback: data.feedback,
        exclude: data.exclude,
        delivery: data.delivery,
      });
      let instructions = baseInstructions;
      let input = baseInput;
      try {
        const { selectLibraryContextForOki } = await import("./oki-hook-library.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const lib = await selectLibraryContextForOki(supabaseAdmin as never, {
          userId,
          request: data.request,
          lang: data.lang,
          hasFrames: false,
        });
        if (lib.enabled && lib.promptBlock) {
          instructions = baseInstructions + "\n\n" + lib.promptBlock;
          if (lib.fallbackNote) {
            input = baseInput + "\nПримечание по базе: " + lib.fallbackNote;
          }
        }
      } catch {
        // При сбое библиотеки остаёмся на базовом промпте без задержки.
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 14000);
      try {
        const text = await callAiModelText({
          call: SMART_FAST,
          instructions,
          input,
          json: {
            name: "overlay_hooks",
            schema: {
              type: "object",
              additionalProperties: false,
              properties: {
                hooks: { type: "array", items: { type: "string" }, minItems: 3, maxItems: 5 },
              },
              required: ["hooks"],
            },
          },
          maxOutputTokens: 320,
          signal: ctrl.signal,
          userId,
          kind: "podlozhka-hooks",
          preferOpenAi: true,
          requirePaid: false,
        });
        const parsed = JSON.parse(text) as { hooks?: unknown };
        if (Array.isArray(parsed.hooks)) {
          rawHooks = parsed.hooks.filter((h): h is string => typeof h === "string");
          if (rawHooks.length > 0) source = "ai";
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      console.warn("Podlozhka hook generation unavailable, using library mechanics fallback");
    }
    const hooks = filterAndNormalizeOverlayHooks(rawHooks, data.request, data.lang, data.feedback, data.exclude, data.delivery);
    return { ok: true, hooks, source };
  });
