import { sanitizeDashes } from "./hook-text";
import { MAX_SPEECH_TEXT, speechSeconds, speechWords } from "./teleprompter";

export type YapingDailyLang = "ru" | "en";

export interface YapingDailyCard {
  id: string;
  topic: string;
  hook: string;
  timing: string;
  script: string;
  done: boolean;
}

export interface YapingDailyPlan {
  dateKey: string;
  cards: YapingDailyCard[];
  updatedAt: string;
}

export const DAILY_PLAN_MIN_CARDS = 3;
export const DAILY_PLAN_MAX_CARDS = 30;
export const DAILY_PLAN_TARGET_REELS = 3;
export const DAILY_PLAN_BATCH_CARDS = 30;
export const DAILY_PLAN_MAX_TOPIC = 140;
export const DAILY_PLAN_MAX_HOOK = 220;
export const DAILY_PLAN_MAX_TIMING = 32;
export const DAILY_PLAN_MAX_INSTRUCTION = 240;

const STORAGE_PREFIX = "xreels:yaping:daily-plan:v1:";

/** Дата по Москве в формате YYYY-MM-DD (для привязки плана дня). */
export function todayPlanDateKey(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Moscow",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  const shifted = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/** Оценочный диапазон длительности ролика по тексту сценария (например «25-35 сек»). */
export function formatTimingRange(script: string, lang: YapingDailyLang): string {
  const sec = Math.max(15, Math.min(90, speechSeconds(script)));
  const low = Math.max(15, Math.floor(sec / 5) * 5 - 5);
  const high = Math.min(90, Math.max(low + 10, Math.ceil(sec / 5) * 5 + 5));
  return lang === "en" ? `${low}-${high} sec` : `${low}-${high} сек`;
}

function cleanLine(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return sanitizeDashes(value).replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function cleanScript(value: unknown): string {
  if (typeof value !== "string") return "";
  return sanitizeDashes(value)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line, idx, arr) => line.length > 0 || (idx > 0 && arr[idx - 1] !== ""))
    .join("\n")
    .trim();
}

export function sanitizeDailyCard(
  raw: unknown,
  fallbackId: string,
  lang: YapingDailyLang,
): YapingDailyCard | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const topic = cleanLine(obj["topic"], DAILY_PLAN_MAX_TOPIC);
  const hook = cleanLine(obj["hook"], DAILY_PLAN_MAX_HOOK);
  const script = cleanScript(obj["script"]);
  if (!topic || !hook || !script) return null;
  if (script.length > MAX_SPEECH_TEXT) return null;
  const words = speechWords(script);
  if (words < 20 || words > 160) return null;
  if (/^(?:```|#{1,6}\s|\{)/m.test(script)) return null;

  const rawTiming = cleanLine(obj["timing"], DAILY_PLAN_MAX_TIMING);
  const timing = /\d/.test(rawTiming) ? rawTiming : formatTimingRange(script, lang);
  const rawId = typeof obj["id"] === "string" ? obj["id"].trim().slice(0, 64) : "";
  const id = rawId && /^[a-zA-Z0-9_-]+$/.test(rawId) ? rawId : fallbackId;
  const done = obj["done"] === true;

  return { id, topic, hook, timing, script, done };
}

function extractJsonBlock(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced?.[1] ?? trimmed).trim();
  try {
    return JSON.parse(candidate);
  } catch {
    const firstObj = candidate.indexOf("{");
    const firstArr = candidate.indexOf("[");
    const start =
      firstObj === -1 ? firstArr : firstArr === -1 ? firstObj : Math.min(firstObj, firstArr);
    if (start === -1) return null;
    const end = Math.max(candidate.lastIndexOf("}"), candidate.lastIndexOf("]"));
    if (end <= start) return null;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

export function parseDailyPlanCards(rawText: string, lang: YapingDailyLang): YapingDailyCard[] {
  const parsed = extractJsonBlock(rawText);
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as Record<string, unknown>)["cards"])
      ? ((parsed as Record<string, unknown>)["cards"] as unknown[])
      : [];

  const cards: YapingDailyCard[] = [];
  const seenTopics = new Set<string>();
  for (let i = 0; i < list.length && cards.length < DAILY_PLAN_MAX_CARDS; i += 1) {
    const card = sanitizeDailyCard(list[i], `day-${Date.now().toString(36)}-${i + 1}`, lang);
    if (!card) continue;
    const key = card.topic.toLowerCase();
    if (seenTopics.has(key)) continue;
    seenTopics.add(key);
    cards.push(card);
  }
  return cards;
}

export function parseSingleDailyCard(
  rawText: string,
  lang: YapingDailyLang,
  fallbackId = `card-${Date.now().toString(36)}`,
): YapingDailyCard | null {
  const parsed = extractJsonBlock(rawText);
  if (!parsed || typeof parsed !== "object") return null;
  if (Array.isArray(parsed)) {
    return parsed.length > 0 ? sanitizeDailyCard(parsed[0], fallbackId, lang) : null;
  }
  const record = parsed as Record<string, unknown>;
  if (record["card"] && typeof record["card"] === "object") {
    return sanitizeDailyCard(record["card"], fallbackId, lang);
  }
  return sanitizeDailyCard(record, fallbackId, lang);
}

export function readLocalDailyPlan(dateKey: string): YapingDailyCard[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + dateKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const cards: YapingDailyCard[] = [];
    for (let i = 0; i < parsed.length && cards.length < DAILY_PLAN_MAX_CARDS; i += 1) {
      const c = sanitizeDailyCard(parsed[i], `local-${i + 1}`, "ru");
      if (c) cards.push(c);
    }
    return cards.length > 0 ? cards : null;
  } catch {
    return null;
  }
}

export function writeLocalDailyPlan(dateKey: string, cards: readonly YapingDailyCard[]): void {
  if (typeof window === "undefined") return;
  try {
    if (cards.length === 0) {
      window.localStorage.removeItem(STORAGE_PREFIX + dateKey);
      return;
    }
    window.localStorage.setItem(STORAGE_PREFIX + dateKey, JSON.stringify(cards));
  } catch {
    // ignore quota / privacy mode errors
  }
}

/**
 * Собирает несколько сценариев Яппинга в единый непрерывный текст для телесуфлёра
 * за один заход (читать можно с оговорками и паузами - просто повтори фразу и иди дальше).
 */
export function buildContinuousTeleprompterScript(
  cards: readonly YapingDailyCard[],
  lang: YapingDailyLang = "ru",
): string {
  const active = cards.filter((c) => !c.done);
  const list = active.length > 0 ? active : [...cards];
  if (list.length === 0) return "";
  return list
    .map((card, idx) => {
      const header =
        lang === "en"
          ? `--- Reel ${idx + 1} of ${list.length}: ${card.topic} ---`
          : `--- Ролик ${idx + 1} из ${list.length}: ${card.topic} ---`;
      return `${header}\n\n${card.script}`;
    })
    .join("\n\n\n");
}
