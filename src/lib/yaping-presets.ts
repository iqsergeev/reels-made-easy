/** Пресеты сценариев Яппинга: обычный сценарий по нише и «Создатель платформы». */
export const YAPING_PRESETS = ["default", "founder"] as const;
export type YapingPreset = (typeof YAPING_PRESETS)[number];

export const YAPING_PRESET_LABELS: Record<"ru" | "en", Record<YapingPreset, { label: string; hint: string }>> = {
  ru: {
    default: { label: "По моей нише", hint: "Польза и мысли по твоей теме" },
    founder: { label: "Создатель платформы", hint: "От первого лица про твой продукт с цепляющим хуком" },
  },
  en: {
    default: { label: "My niche", hint: "Value and ideas on your topic" },
    founder: { label: "Platform founder", hint: "First person about your product with a sharp hook" },
  },
};

export function normalizeYapingPreset(value: unknown): YapingPreset {
  return value === "founder" ? "founder" : "default";
}

/** Дополнительные правила промпта для пресета «Создатель платформы». Пустая строка для обычного пресета. */
export function yapingPresetPrompt(preset: YapingPreset | undefined, lang: "ru" | "en" = "ru"): string {
  if (preset !== "founder") return "";
  return [
    "PRESET: platform founder.",
    "Write strictly in the first person as the founder/creator of the author's own product or platform, talking live into the camera.",
    "The first 2-3 seconds must be a sharp hook: launch backstage, an unusual thought, a contrast, a failure or insight, a number, or a provocative question.",
    "Then 3-4 dense meaning blocks and a natural closing call to action without pressure.",
    "If the profile, memory or topic names the author's product or platform, weave in its real details from that data only; if no product is named, speak as the creator of their own platform or service in general terms.",
    "No advertising clichés or corporate jargon, no invented metrics, clients or numbers that are not in the data.",
    lang === "ru"
      ? "Speak to the viewer with 'ты'. Never use the words 'тариф', 'тарифы', 'Цех', 'Производство' and never name third-party services or tools."
      : "Never name third-party services or tools.",
  ].join(" ");
}
