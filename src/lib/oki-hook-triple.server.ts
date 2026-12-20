import { ensureHookTriple, type ChatHookItem } from "./oki-hook-triple";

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
        promptContext: [memory.facts, memory.voice, memory.stories].filter(Boolean).join("\n"),
      },
      3,
    );
    hooks = raw.filter((item): item is string => typeof item === "string");
  } catch {
    hooks = [];
  }
  return ensureHookTriple(hooks, memory, lang);
}
