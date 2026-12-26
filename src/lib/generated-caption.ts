/**
 * Описание (caption) AI-ролика из «Моего контента» в медиаплане (1.669).
 * Хранится в generated_content.params.publish_caption - тот же ключ, что у описания карусели,
 * без миграции БД. Правка описания меняет только этот ключ: слот (mediaplan_at), режим и звук остаются.
 */
import { generatedPlannedAt } from "./mediaplan-send";

export const GENERATED_CAPTION_KEY = "publish_caption";
export const GENERATED_CAPTION_MAX = 2200;

/** Режимы Reels, которые можно хранить у AI-ролика (если когда-нибудь выберут свой). */
export const GENERATED_MODE_KEY = "reels_mode";

type Params = Record<string, unknown> | null | undefined;

function asParams(params: unknown): Record<string, unknown> {
  return params && typeof params === "object" && !Array.isArray(params) ? (params as Record<string, unknown>) : {};
}

/** Сохранённое описание AI-ролика или null, если своего описания нет. */
export function generatedCaption(params: unknown): string | null {
  const v = asParams(params)[GENERATED_CAPTION_KEY];
  return typeof v === "string" && v.trim() ? v : null;
}

/** AI-ролик: видео или аватар из генераций (не картинка и не карусель). */
export function isGeneratedReelKind(kind: unknown): boolean {
  return kind === "video" || kind === "avatar";
}

/** Новые params с описанием. Пустая строка убирает своё описание. Остальные ключи не трогаем. */
export function withGeneratedCaption(params: unknown, caption: string): Record<string, unknown> {
  const next = { ...asParams(params) };
  const clean = caption.replace(/\r\n/g, "\n").trim().slice(0, GENERATED_CAPTION_MAX);
  if (clean) next[GENERATED_CAPTION_KEY] = clean;
  else delete next[GENERATED_CAPTION_KEY];
  return next;
}

/** Свой режим AI-ролика, если записан. */
export function generatedOwnMode(params: unknown): "trial" | "feed" | "reels" | null {
  const v = asParams(params)[GENERATED_MODE_KEY];
  return v === "trial" || v === "feed" || v === "reels" ? v : null;
}

export type GeneratedCalendarSource = {
  id: string;
  kind: string;
  model?: string | null;
  prompt?: string | null;
  params: unknown;
  status?: string | null;
  hidden?: boolean | null;
  created_at?: string | null;
};

export type GeneratedCalendarEntry = {
  id: string;
  source: "ai";
  kind: string;
  model: string | null;
  scheduledFor: string;
  dayMoscow: string;
  hook: string;
  caption: string | null;
  publishStatus: string;
  reelsMode: string;
  sound: "original" | "music";
  networks: { platform: string; status: string }[];
};

function cleanTitle(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.replace(/^[-•–—\s]+/, "").trim() || trimmed;
}

/** Запланированные AI-ролики пользователя для MCP get_calendar. */
export function generatedCalendarEntries(
  rows: GeneratedCalendarSource[],
  opts: { accountMode: string; from?: string; to?: string },
): GeneratedCalendarEntry[] {
  const day = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Moscow" });
  const out: GeneratedCalendarEntry[] = [];
  for (const g of rows) {
    if (g.hidden === true) continue;
    if (!isGeneratedReelKind(g.kind)) continue;
    if (g.status && g.status !== "ready") continue;
    const p = asParams(g.params);
    const at = generatedPlannedAt(p);
    if (!at) continue;
    const d = day(at);
    if (opts.from && d < opts.from) continue;
    if (opts.to && d > opts.to) continue;
    const ps = typeof p["publish_status"] === "string" ? (p["publish_status"] as string) : "";
    const publishStatus =
      ps === "published" || ps === "partial"
        ? "published"
        : ps === "scheduled" || ps === "publishing"
          ? ps
          : ps === "failed"
            ? "failed"
            : "none";
    const music = p["music"];
    out.push({
      id: g.id,
      source: "ai",
      kind: g.kind,
      model: g.model ?? null,
      scheduledFor: new Date(at).toISOString(),
      dayMoscow: d,
      hook: cleanTitle(g.prompt ?? "").slice(0, 200),
      caption: generatedCaption(p),
      publishStatus,
      reelsMode: generatedOwnMode(p) ?? opts.accountMode,
      sound: music === "trending" ? "music" : "original",
      networks: [],
    });
  }
  return out.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
}
