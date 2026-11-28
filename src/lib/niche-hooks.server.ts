import type { ResponsesModels } from "@lovable.dev/ai-gateway";
import { HOOK_MAX, NICHE_HOOKS, nichePrompt, type HookLang } from "./cabinet-content";
import { HOOK_MECHANISMS_RU, unpackPromptBlock, type UnpackProfile } from "./unpack";

/** Генерирует хуки для первого кадра под направление через AI gateway.
 *  Бросает ошибку при сбое - вызывающий код подставляет заготовки. */
export async function generateNicheHooks(
  niche: string | null,
  lang: HookLang,
  count: number,
  nicheSubtype?: string | null,
): Promise<string[]> {
  const { generateResponse } = await import("@lovable.dev/ai-gateway");
  const { id, label } = nichePrompt(niche, nicheSubtype);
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

export type HookBrief = {
  niche: string | null;
  /** Подтип направления: id (realtor, psychologist…) или свой текст. */
  nicheSubtype?: string | null;
  codeWord: string;
  product: string;
  audience: string;
  tone: "ty" | "vy";
  notes: string[];
  /** Пара слов о себе из онбординга (если человек выбрал форму, а не скриншот). */
  about?: string;
  lang: HookLang;
  /** Полная распаковка: боли, язык аудитории, отличия, тон. Есть - общие заготовки не подставляем. */
  unpack?: UnpackProfile | null;
  /** Хуки, которые у человека уже были: не повторять и не пересказывать. */
  avoid?: string[];
};

/** Промпт хуков: контекст автора, распаковка, примеры стиля и история (чистая функция для тестов). */
export function briefHooksInput(brief: HookBrief, count: number): string {
  const { id, label, personal } = nichePrompt(brief.niche, brief.nicheSubtype);
  const address = brief.tone === "vy" ? "на «вы»" : "на «ты»";
  const context = [
    `Направление автора: ${label}.`,
    personal ? "Это личный блог: хуки про жизнь автора, мысли и личные истории, а не про клиентов и продажи." : "",
    brief.about && `Автор о себе: ${brief.about}.`,
    brief.product && `Что продаёт автор: ${brief.product}.`,
    brief.audience && `Кому это нужно: ${brief.audience}.`,
    brief.notes.length ? `Наблюдения по Instagram-профилю: ${brief.notes.join("; ")}.` : "",
    `Обращение к зрителю: ${address}.`,
    unpackPromptBlock(brief.unpack, brief.lang),
  ]
    .filter(Boolean)
    .join("\n");
  // С распаковкой общие заготовки направления не нужны: стиль - заготовки под самого автора.
  const examples = brief.unpack?.hookAngles.length ? brief.unpack.hookAngles.slice(0, 8) : NICHE_HOOKS[id][brief.lang];
  const avoid = (brief.avoid ?? []).filter(Boolean).slice(0, 40);
  return [
    context,
    `${brief.unpack ? "Заготовки под этого автора (стиль, не копируй дословно)" : "Примеры стиля"}:\n${examples.join("\n")}`,
    brief.unpack
      ? `Каждый хук - на своём механизме, по кругу: ${HOOK_MECHANISMS_RU.join(", ")}. Каждый хук бьёт в конкретную боль, желание или сомнение из распаковки.`
      : "",
    avoid.length ? `Эти хуки у автора уже были - не повторяй и не пересказывай их:\n${avoid.join("\n")}` : "",
    `Write exactly ${count} hooks. Return JSON.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export type HookGenerateOptions = {
  model?: ResponsesModels;
  maxRetries?: number;
  signal?: AbortSignal;
};

/** Хуки для конкретных подложек: направление + бриф + разбор профиля, с кодовым словом.
 *  Бросает ошибку при сбое - вызывающий код подставляет заготовки. */
export async function generateBriefHooks(brief: HookBrief, count: number, options?: HookGenerateOptions): Promise<unknown[]> {
  const { generateResponse } = await import("@lovable.dev/ai-gateway");
  const { HOOK_TEXT_MAX } = await import("./hook-text");
  const language = brief.lang === "en" ? "English" : "Russian";
  const res = await generateResponse({
    model: options?.model ?? "openai/gpt-6-astra",
    instructions: `You write on-screen hooks for the first frame of Instagram Reels / TikTok. Language: ${language}. Each hook is one punchy line that stops the scroll. Do not include a call to comment, a code word, or any "comment / напиши в комментариях" sentence: that belongs only in the post caption, not on the video. Never use an em dash or en dash (U+2013, U+2014); use a hyphen-minus "-" only. At most ${HOOK_TEXT_MAX} characters each, no hashtags, no emoji. Every hook different.`,
    input: briefHooksInput(brief, count),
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
    ...(options?.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
    ...(options?.signal ? { signal: options.signal } : {}),
  });
  const r = res as unknown as { output_text?: string; output?: Array<{ content?: Array<{ type: string; text?: string }> }> };
  const text = r.output_text ?? r.output?.flatMap((o) => o.content ?? []).find((c) => c.type === "output_text")?.text ?? "";
  const hooks = (JSON.parse(text) as { hooks: unknown[] }).hooks;
  if (!Array.isArray(hooks) || hooks.length === 0) throw new Error("No hooks");
  return hooks;
}
