/** Три хука под разными углами для чата OKI. */
import { sanitizeDashes } from "./hook-text";

export type HookAngleId = "pain" | "myth" | "story";
export type HookReaction = "hit" | "miss" | "formal";

export type ChatHookItem = {
  angle: HookAngleId;
  label: string;
  text: string;
};

const LABELS = {
  ru: { pain: "Боль", myth: "Миф", story: "История" },
  en: { pain: "Pain", myth: "Myth", story: "Story" },
} as const;

export function hookAngleLabel(angle: HookAngleId, lang: "ru" | "en"): string {
  return LABELS[lang][angle];
}

function cleanHook(raw: string): string {
  return sanitizeDashes(raw.replace(/\s+/g, " ").trim()).slice(0, 120);
}

/** Всегда ровно три хука. Если модели не хватило строк, добираем углами из памяти, без выдуманных историй. */
export function ensureHookTriple(
  hooks: readonly string[],
  memory: { facts: string; voice: string; stories: string },
  lang: "ru" | "en",
): ChatHookItem[] {
  const topic = memory.facts.split("\n").map((line) => line.replace(/^[-*]\s*/, "").trim()).find(Boolean) ?? "";
  const story = memory.stories.split("\n").map((line) => line.replace(/^[-*]\s*/, "").trim()).find(Boolean) ?? "";
  const fallback =
    lang === "en"
      ? [
          topic ? `The part your people get stuck on in ${topic}` : "The part your people keep getting stuck on",
          topic ? `The myth about ${topic} that wastes their time` : "The myth that wastes your audience's time",
          story ? `What happened when ${story}` : "A real moment from your work, if you have one",
        ]
      : [
          topic ? `На чём люди застревают в теме «${topic}»` : "На чём твои люди обычно застревают",
          topic ? `Миф про «${topic}», из-за которого теряют время` : "Миф, из-за которого твоя аудитория теряет время",
          story ? `Что было, когда ${story}` : "Живой случай из твоей работы, если он есть",
        ];
  const angles: HookAngleId[] = ["pain", "myth", "story"];
  return angles.map((angle, i) => ({
    angle,
    label: hookAngleLabel(angle, lang),
    text: cleanHook(hooks[i] || fallback[i] || fallback[0]!),
  }));
}

export function hookReactionLine(hook: string, reaction: HookReaction, lang: "ru" | "en"): string {
  const label =
    lang === "en"
      ? reaction === "hit" ? "landed" : reaction === "miss" ? "missed" : "too formal"
      : reaction === "hit" ? "зашло" : reaction === "miss" ? "мимо" : "слишком официально";
  return lang === "en" ? `Hook reaction: "${cleanHook(hook)}" - ${label}.` : `Реакция на хук: «${cleanHook(hook)}» - ${label}.`;
}
