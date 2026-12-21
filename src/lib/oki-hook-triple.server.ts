import { OKI_NO_CLICKBAIT_RULE_EN, OKI_NO_CLICKBAIT_RULE_RU } from "./oki-storytelling";
import {
  cleanChatHook,
  ensureHookTriple,
  fallbackRewriteHook,
  hookAngleLabel,
  type ChatHookItem,
  type HookAngleId,
} from "./oki-hook-triple";

/** Три хука для чата: сначала модель по памяти, при сбое - углы из тех же слоёв. */
export async function buildChatHookTriple(userId: string, lang: "ru" | "en"): Promise<ChatHookItem[]> {
  const { loadMemoryLayers } = await import("./author-unpack.server");
  const memory = await loadMemoryLayers(userId);
  let hooks: string[] = [];
  try {
    const { generateBriefHooks } = await import("./niche-hooks.server");
    const { loadUnpackProfile } = await import("./unpack.server");
    const unpack = await loadUnpackProfile(userId).catch(() => null);
    const raw = await generateBriefHooks(
      {
        niche: null,
        codeWord: "",
        product: memory.facts.slice(0, 200),
        audience: "",
        tone: "ty",
        notes: [],
        about: memory.voice.slice(0, 200),
        lang,
        unpack,
        promptContext: [
          memory.facts,
          memory.voice,
          memory.stories,
          lang === "en"
            ? "Keep each cover hook grounded in 4 pillars (topic, audience, goal, specific video context), spark curiosity/emotion/recognition from the first line, no clichés, no 'not X, but Y', no invented facts."
            : "Строй каждый хук для обложки Reels на 4 опорах (тема, аудитория, цель ролика, содержание видео), вызывай любопытство, эмоцию или узнавание с первой фразы, без клише, без «не X, а Y» и без выдуманных фактов.",
          lang === "en" ? OKI_NO_CLICKBAIT_RULE_EN : OKI_NO_CLICKBAIT_RULE_RU,
        ]
          .filter(Boolean)
          .join("\n"),
      },
      3,
    );
    hooks = raw.filter((item): item is string => typeof item === "string");
  } catch {
    hooks = [];
  }
  return ensureHookTriple(hooks, memory, lang);
}

/** Переписать один хук того же угла после «Мимо» или «Слишком официально». Без ошибок наружу: при сбое - живой запасной вариант. */
export async function rewriteChatHook(
  userId: string,
  opts: {
    angle: HookAngleId;
    hook: string;
    reaction: "miss" | "formal";
    triedHooks?: readonly string[] | undefined;
    lang: "ru" | "en";
  },
): Promise<string> {
  const { loadMemoryLayers } = await import("./author-unpack.server");
  const memory = await loadMemoryLayers(userId).catch(() => ({ facts: "", voice: "", stories: "" }));
  const tried = new Set(
    [opts.hook, ...(opts.triedHooks ?? [])].map((h) => cleanChatHook(h).toLowerCase().replace(/ё/g, "е")),
  );
  try {
    const { generateBriefHooks } = await import("./niche-hooks.server");
    const { loadUnpackProfile } = await import("./unpack.server");
    const unpack = await loadUnpackProfile(userId).catch(() => null);
    const angleLabel = hookAngleLabel(opts.angle, opts.lang);
    const guidance =
      opts.lang === "en"
        ? opts.reaction === "formal"
          ? `Rewrite this "${angleLabel}" hook to sound simpler, conversational, casual, and direct. Avoid stiff wording. Rejected hook: "${opts.hook}".`
          : `The user said this "${angleLabel}" hook missed. Write a fresh, sharper "${angleLabel}" hook from a different angle. Rejected hook: "${opts.hook}".`
        : opts.reaction === "formal"
          ? `Перепиши хук угла «${angleLabel}» проще, живее, разговорно, на «ты», без канцелярита и умных терминов. Не зашёл из-за официальности: «${opts.hook}».`
          : `Пользователь нажал «Мимо» на хук угла «${angleLabel}». Придумай другой, более точный хук этого же угла без повторения старого захода. Мимо: «${opts.hook}».`;
    const raw = await generateBriefHooks(
      {
        niche: null,
        codeWord: "",
        product: memory.facts.slice(0, 200),
        audience: "",
        tone: "ty",
        notes: [guidance],
        about: memory.voice.slice(0, 200),
        lang: opts.lang,
        unpack,
        promptContext: [guidance, opts.lang === "en" ? OKI_NO_CLICKBAIT_RULE_EN : OKI_NO_CLICKBAIT_RULE_RU, memory.facts, memory.voice, memory.stories].filter(Boolean).join("\n"),
      },
      2,
    );
    const picked = raw
      .filter((item): item is string => typeof item === "string")
      .map(cleanChatHook)
      .find((item) => item.length > 0 && !tried.has(item.toLowerCase().replace(/ё/g, "е")));
    if (picked) return picked;
  } catch {
    // Любой сбой модели или отсутствие подписки - отдаём запасной переписанный вариант, не роняем диалог.
  }
  return fallbackRewriteHook({
    angle: opts.angle,
    hook: opts.hook,
    reaction: opts.reaction,
    triedHooks: opts.triedHooks,
    memory,
    lang: opts.lang,
  });
}
