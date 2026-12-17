import { cleanSubtype, type Brief } from "./cabinet-content";
import type { WorkshopStoryIdea } from "./workshop-story-ideas";

export function preparedWorkshopStoryBrief(
  accountId: string | null,
  idea: WorkshopStoryIdea,
  lang: "ru" | "en",
  tone: Brief["tone"],
) {
  return { accountId, preparedStoryIdea: idea, lang, tone, niche: null as null };
}

export type ProductionTextNote = { topic: string; audience: string };
export const EMPTY_PRODUCTION_TEXT_NOTE: ProductionTextNote = { topic: "", audience: "" };

export function manualScenarioBriefError(
  topic: string, audience: string, lang: "ru" | "en",
): string | null {
  if (topic.trim() && audience.trim()) return null;
  return lang === "en"
    ? "Enter a topic or product and who it's for before writing the stories."
    : "Укажи тему или продукт и для кого он, чтобы написать сценарии.";
}

export function productionTextBriefInput(
  brief: Brief,
  lang: "ru" | "en",
  accountId?: string | null,
  note = EMPTY_PRODUCTION_TEXT_NOTE,
  manualScenario = false,
) {
  if (manualScenario && accountId === null) {
    return {
      accountId, manualScenario: true as const,
      niche: null, nicheSubtype: "", about: "", notes: [] as string[],
      product: note.topic.trim().slice(0, 200),
      audience: note.audience.trim().slice(0, 200),
      tone: brief.tone, lang,
    };
  }
  if (typeof accountId === "string") {
    // Cabinet's saved fields have no account ID. A selected Instagram receives only
    // this explicit session brief, not old product/audience data from another scope.
    return {
      accountId, niche: null, nicheSubtype: "", about: "", notes: [] as string[],
      product: note.topic.trim().slice(0, 200),
      audience: note.audience.trim().slice(0, 200),
      tone: brief.tone, lang,
    };
  }
  return {
    ...(accountId === undefined ? {} : { accountId }),
    niche: brief.niche || null,
    nicheSubtype: cleanSubtype(brief.niche, brief.nicheSubtype),
    product: brief.product.slice(0, 200),
    audience: brief.audience.slice(0, 200),
    tone: brief.tone,
    // These are legacy observations from a screenshot and have no account ID.
    notes: accountId === undefined ? brief.notes.slice(0, 5).map((value) => value.slice(0, 300)) : [],
    about: brief.about.slice(0, 600),
    lang,
  };
}
