import { sanitizeDashes } from "./hook-text";
import type { ChatAccount } from "./chat-account";

export function selectedProductionAccount(
  accounts: readonly ChatAccount[],
  id: string,
): ChatAccount | null {
  return accounts.find((account) => account.platform === "instagram" && account.id === id) ?? null;
}

type Facts = Partial<Record<"topic" | "offer" | "audience" | "tone" | "style", string>>;
const IMAGE_PROMPT_MAX = 4000;

/** Формирует только редактируемый промпт: модель здесь не вызывается. */
export function imageDraftFromMemory(
  brief: string,
  facts: Facts,
  lang: "ru" | "en",
): string | null {
  const prompt =
    brief.trim() ||
    (lang === "en"
      ? "Create a cover image for a post based on the author’s topic. Use one clear visual focus; do not make up claims or numbers."
      : "Создай обложку для публикации по теме автора. Один чёткий визуальный акцент; не выдумывай обещания и цифры.");
  if (prompt.length > IMAGE_PROMPT_MAX) return null;
  const labels =
    lang === "en"
      ? {
          topic: "Author’s topic",
          audience: "Audience",
          tone: "Tone",
          style: "Visual style",
          offer: "Product or service",
        }
      : {
          topic: "Тематика автора",
          audience: "Аудитория",
          tone: "Тон",
          style: "Визуальный стиль",
          offer: "Продукт или услуга",
        };
  const lines: string[] = [];
  for (const key of ["style", "tone", "audience", "topic", "offer"] as const) {
    const raw = facts[key];
    if (!raw) continue;
    const text = sanitizeDashes(raw)
      .replace(/https?:\/\/\S+/giu, "")
      .replace(/\s+/gu, " ")
      .trim();
    if (!text) continue;
    const snippet = text.length > 300 ? text.slice(0, 298).replace(/\s\S*$/u, "") + "…" : text;
    lines.push(labels[key] + ": " + snippet);
  }
  const line = [prompt, "", ...lines].join("\n");
  return lines.length && line.length <= IMAGE_PROMPT_MAX ? line : null;
}
