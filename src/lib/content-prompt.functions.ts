/**
 * «Мой контент»: кнопка «Промпты может написать OKI» в нижней плашке генерации.
 * Берёт память аккаунта, модель, режим и набросок - возвращает готовый промпт. Генерацию не запускает.
 * Текстовая модель идёт через общий хелпер (автоматический фолбэк на xAI при 429/5xx).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { contentModel } from "./content-models";

const DAILY_CAP = 60;
const calls = new Map<string, { day: string; n: number }>();

export const writeContentPrompt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ model: z.string().max(64), draft: z.string().max(2000), aspect: z.string().max(10) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    try {
      const { checkOkiAccess } = await import("./oki-gate.server");
      if ((await checkOkiAccess(context.userId)) !== null) return { ok: false as const, error: "subscription" as const };
      const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
      const u = calls.get(context.userId);
      const n = u && u.day === day ? u.n : 0;
      if (n >= DAILY_CAP) return { ok: false as const, error: "limit" as const };
      calls.set(context.userId, { day, n: n + 1 });
      const model = contentModel(data.model);
      const { loadMemoryFacts } = await import("./oki-memory.server");
      const facts = (await loadMemoryFacts(context.userId)).slice(0, 30).map((f) => "- " + f.text.slice(0, 200)).join("\n");
      const mode = model.group === "image" ? "картинка" : "видео";
      const instructions = [
        "Ты OKI - помощник автора коротких роликов. Напиши один готовый промпт для нейросети " + model.name + " (режим: " + mode + ", формат " + data.aspect + ").",
        "Учитывай нишу, тон и аудиторию автора из памяти. Если есть набросок - развивай именно его.",
        model.group === "image"
          ? "Опиши кадр: объект, композиция, свет, стиль, детали. 40-90 слов."
          : "Опиши ролик: что в кадре, движение камеры, свет, атмосфера, звук. 60-120 слов.",
        "Пиши на русском, только короткое тире «-». Верни только сам промпт без пояснений и кавычек.",
        facts ? "Память автора:\n" + facts : "Памяти пока нет - сделай универсальный сильный промпт.",
      ].join("\n");
      const { callAiModelText } = await import("./ai-model-call.server");
      const text = await callAiModelText({
        call: { surface: "responses", model: "openai/gpt-5.4-mini" },
        instructions,
        input: data.draft.trim() || "Придумай идею сам по памяти автора.",
        maxOutputTokens: 600,
        userId: context.userId,
        kind: "content-prompt",
      });
      const prompt = text.replace(/—/g, "-").replace(/^["«]|["»]$/g, "").trim().slice(0, 4000);
      if (prompt.length < 5) return { ok: false as const, error: "empty" as const };
      return { ok: true as const, prompt };
    } catch (e) {
      console.error("content prompt failed", e instanceof Error ? e.message : "error");
      return { ok: false as const, error: "unavailable" as const };
    }
  });
