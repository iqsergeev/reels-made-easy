import { HOOK_MAX, NICHES, NICHE_HOOKS, isNicheId, type HookLang } from "./cabinet-content";

/** Генерирует хуки для первого кадра под нишу через AI gateway.
 *  Бросает ошибку при сбое — вызывающий код подставляет заготовки. */
export async function generateNicheHooks(niche: string | null, lang: HookLang, count: number): Promise<string[]> {
  const { generateResponse } = await import("@lovable.dev/ai-gateway");
  const id = isNicheId(niche) ? niche : "expert";
  const label = NICHES.find((n) => n.id === id)!.label;
  const examples = NICHE_HOOKS[id][lang].join("\n");
  const language = lang === "en" ? "English" : "Russian";
  const res = await generateResponse({
    model: "openai/gpt-6-astra",
    instructions: `You write short on-screen hooks for the first frame of Instagram Reels / TikTok. Language: ${language}. Each hook at most ${HOOK_MAX} characters, no hashtags, no emoji, no quotes. Every hook different.`,
    input: `Niche: ${label}. Write exactly ${count} hooks in the style of these examples:\n${examples}\nReturn JSON.`,
    text: {
      format: {
        type: "json_schema",
        name: "hooks",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["hooks"],
          properties: { hooks: { type: "array", items: { type: "string" } } },
        },
      },
    },
  });
  const r = res as unknown as { output_text?: string; output?: Array<{ content?: Array<{ type: string; text?: string }> }> };
  const text = r.output_text ?? r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ?? "";
  const hooks = (JSON.parse(text) as { hooks: unknown[] }).hooks
    .map((h) => String(h).trim().replace(/^["«]|["»]$/g, ""))
    .filter((h) => h.length > 0 && h.length <= HOOK_MAX);
  if (hooks.length < count) throw new Error("Not enough hooks");
  return hooks.slice(0, count);
}
