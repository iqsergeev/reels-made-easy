import { speechSeconds } from "./teleprompter";

export type YappingAspectRatio = "9:16" | "16:9";
export type YappingDraftStatus = "draft" | "recorded";
export type YappingScenarioCount = 1 | 3;
export type YappingTopicMode = "niche" | "custom";

export type YappingGeneratedScenario = {
  id: string;
  slotLabel?: string;
  hook: string;
  scriptText: string;
  durationSec: number;
  aspectRatio: YappingAspectRatio;
};

export type YappingDraft = {
  id: string;
  userId: string;
  title: string;
  scriptText: string;
  durationSec: number;
  aspectRatio: YappingAspectRatio;
  status: YappingDraftStatus;
  createdAt: string;
  updatedAt: string;
};

export type YappingDraftInput = {
  title: string;
  scriptText: string;
  durationSec?: number | undefined;
  aspectRatio: YappingAspectRatio;
};

export function normalizeYappingAspectRatio(value: unknown): YappingAspectRatio {
  return value === "16:9" ? "16:9" : "9:16";
}

export function normalizeYappingDraftStatus(value: unknown): YappingDraftStatus {
  return value === "recorded" ? "recorded" : "draft";
}

export function sanitizeYappingCopy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[—–]/g, "-")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function estimateYappingDurationSec(scriptText: string, hintSec?: unknown): number {
  if (typeof hintSec === "number" && Number.isFinite(hintSec) && hintSec >= 10 && hintSec <= 240) {
    return Math.round(hintSec);
  }
  const computed = speechSeconds(scriptText);
  if (computed > 0) return Math.min(180, Math.max(15, computed));
  return 35;
}

const DEFAULT_SLOT_LABELS_RU = ["Утро", "День", "Вечер"] as const;
const DEFAULT_SLOT_LABELS_EN = ["Morning", "Afternoon", "Evening"] as const;

export function parseGeneratedYappingScenarios(
  raw: string,
  count: YappingScenarioCount,
  aspectRatio: YappingAspectRatio,
  lang: "ru" | "en" = "ru",
): YappingGeneratedScenario[] {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        parsed = JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        parsed = null;
      }
    }
  }

  const list: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { scenarios?: unknown[] }).scenarios)
      ? (parsed as { scenarios: unknown[] }).scenarios
      : [];

  const slotDefaults = lang === "en" ? DEFAULT_SLOT_LABELS_EN : DEFAULT_SLOT_LABELS_RU;
  const out: YappingGeneratedScenario[] = [];

  for (let i = 0; i < list.length && out.length < count; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawHook = typeof obj["hook"] === "string" ? obj["hook"] : typeof obj["title"] === "string" ? obj["title"] : "";
    const rawScript =
      typeof obj["scriptText"] === "string"
        ? obj["scriptText"]
        : typeof obj["script_text"] === "string"
          ? obj["script_text"]
          : typeof obj["script"] === "string"
            ? obj["script"]
            : "";
    const scriptText = sanitizeYappingCopy(rawScript);
    if (!scriptText) continue;
    const hookClean = sanitizeYappingCopy(rawHook) || scriptText.split(/\n|[.!?]/)[0]?.trim().slice(0, 90) || (lang === "en" ? "Scenario" : "Сценарий");
    const rawSlot = typeof obj["slotLabel"] === "string" ? sanitizeYappingCopy(obj["slotLabel"]) : "";
    const slotLabel = count === 3 ? rawSlot || slotDefaults[out.length] : rawSlot || undefined;
    const durationSec = estimateYappingDurationSec(scriptText, obj["durationSec"] ?? obj["duration_sec"]);
    out.push({
      id: `yap-${Date.now()}-${out.length + 1}`,
      ...(slotLabel ? { slotLabel } : {}),
      hook: hookClean.slice(0, 140),
      scriptText: scriptText.slice(0, 4000),
      durationSec,
      aspectRatio,
    });
  }

  return out;
}
