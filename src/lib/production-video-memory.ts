import { z } from "zod";
import type { AuthorFacts } from "./author-context";
import { hookForVideo, sanitizeDashes } from "./hook-text";

export const videoMemoryInput = z.object({
      source: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("author") }).strict(),
        z.object({ kind: z.literal("instagram"), accountId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u) }).strict(),
      ]),
      format: z.enum(["video", "hook"]),
      count: z.number().int().min(1).max(30).default(1),
      brief: z.string().trim().max(2000),
      lang: z.enum(["ru", "en"]),
    }).strict();

export type VideoMemoryFormat = "video" | "hook";
export type VideoMemoryDraft = { text: string; headlines: string[] };

function excerpt(value: string | undefined, max: number) {
  const clean = sanitizeDashes(value ?? "")
    .replace(/https?:\/\/\S+/giu, "")
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/^["«]+|["».!?;]+$/gu, "");
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1).replace(/\s+\S*$/u, "").trimEnd();
  return (cut || clean.slice(0, max - 1)) + "…";
}

/**
 * Заполняет редактируемое поле, а не задачу генерации. Из Памяти берёт только
 * подтверждённую тему/продукт как цитату, без биографий, историй или обещаний.
 */
export function videoDraftFromMemory(
  facts: AuthorFacts,
  format: VideoMemoryFormat,
  brief: string,
  lang: "ru" | "en",
  count = 1,
): VideoMemoryDraft | null {
  const theme = excerpt(facts.offer, 80) || excerpt(facts.topic, 80);
  if (!theme) return null;
  const english = lang === "en";
  const hook = hookForVideo(english ? `“${theme}”: what should you start with?` : `«${theme}»: с чего начать?`);
  if (format === "hook") {
    const alternatives = english ? [
      hook,
      `One thing to check before trying “${theme}”`,
      `“${theme}”: a mistake beginners can avoid`,
      `What to try first with “${theme}”`,
    ] : [
      hook,
      `Что проверить перед тем, как пробовать «${theme}»`,
      `«${theme}»: ошибка, которой можно избежать в начале`,
      `«${theme}»: что попробовать в первую очередь?`,
    ];
    const headlines = Array.from({ length: Math.min(30, Math.max(1, count)) }, (_, i) =>
      hookForVideo(alternatives[i % alternatives.length]!),
    );
    return { text: hook, headlines };
  }

  const prompt = [
    brief.trim(),
    english ? "Create a short demonstration, not a testimonial." : "Сними короткую демонстрацию, а не отзыв.",
    english ? `Opening title: ${hook}` : `Заголовок в первом кадре: ${hook}`,
    english
      ? "Show a single first step in close-up. Finish on an example of what the viewer can try next. No statistics or claims about results."
      : "Крупным планом покажи одно простое действие для новичка. Заверши примером того, что зритель может попробовать сам. Без статистики и обещаний результата.",
  ].filter(Boolean).join("\n\n");
  return { text: prompt, headlines: [] };
}
