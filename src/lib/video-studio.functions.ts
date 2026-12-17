/**
 * «Видео с нейросетями» (1.443): короткий запрос -> подробный промпт для карточки и одна строка ответа.
 * Модель - только платным и админам (как OKI), иначе честная заготовка без модели. Генерацию не запускает.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeVideoReply } from "./video-studio-copy";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "prompt"],
  properties: { reply: { type: "string" }, prompt: { type: "string" } },
} as const;

const DAILY_CAP = 40;
const calls = new Map<string, { day: string; n: number }>();

export const expandVideoPrompt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ prompt: z.string().trim().min(1).max(2000), duration: z.number().int().min(1).max(30), aspect: z.string().max(8) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const fallback = { ok: true as const, ai: false, reply: "", prompt: data.prompt };
    try {
      const { canUseLegacyProduction } = await import("./production-launch.server");
      if (!(await canUseLegacyProduction(context.userId))) return fallback;
      const { checkOkiAccess } = await import("./oki-gate.server");
      if ((await checkOkiAccess(context.userId)) !== null) return fallback;
      const day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
      const u = calls.get(context.userId);
      const n = u && u.day === day ? u.n : 0;
      if (n >= DAILY_CAP) return fallback;
      calls.set(context.userId, { day, n: n + 1 });
      const { callAiModelText } = await import("./ai-model-call.server");
      const instructions = [
        "Ты помогаешь сделать короткое видео нейросетью (Seedance). Пользователь пишет короткую идею.",
        "prompt - подробный промпт на английском для видеомодели: один связный кадр или 2-3 кадра со склейкой, что в кадре, свет, движение камеры, звук и атмосфера. 60-120 слов. Без текста на экране, если пользователь не просил.",
        "reply - одна строка на русском, на «ты»: что получится, длительность и формат, в конце «Проверь карточку и нажми «Создать».». Только короткое тире «-».",
        "Длительность " + data.duration + " с, формат " + data.aspect + ". Ответ - только JSON по схеме.",
      ].join("\n");
      const text = await callAiModelText({
        call: { surface: "responses", model: "openai/gpt-5.4-mini" },
        instructions,
        input: data.prompt,
        json: { name: "video_prompt", schema: SCHEMA as unknown as Record<string, unknown> },
        maxOutputTokens: 700,
        userId: context.userId,
        kind: "video-prompt",
      });
      const j = JSON.parse(text) as { reply?: unknown; prompt?: unknown };
      const prompt = typeof j.prompt === "string" && j.prompt.trim().length > 10 ? j.prompt.trim().slice(0, 4000) : data.prompt;
      const reply = typeof j.reply === "string" ? sanitizeVideoReply(j.reply).slice(0, 300) : "";
      return { ok: true as const, ai: true, reply, prompt };
    } catch (e) {
      console.error("video prompt expand failed", e instanceof Error ? e.message : "error");
      return fallback;
    }
  });
