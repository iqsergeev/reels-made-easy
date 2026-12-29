/**
 * Лента трендов: строгий отбор по фактической дате публикации и сортировка после фильтра,
 * шаблоны «Повтори тренд» без неподтверждённых цифр и формат разбора ролика.
 */
import type { TrendFeedItem, TrendTemplate, TrendTemplateBeat } from "./trends.server";

export type TrendsFeedQuery = {
  platform: string;
  sort: string;
  niche: string;
  language: string;
  period: string;
  audienceTier: string;
  duration: string;
  minOutlier: number | null;
};

const PERIOD_HOURS: Record<string, number> = {
  "24h": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
  "90d": 24 * 90,
};

export function trendWithinPeriod(
  publishedAt: string | null | undefined,
  period: string,
  now = Date.now(),
): boolean {
  const hours = PERIOD_HOURS[period];
  if (!hours) return true;
  if (!publishedAt) return false;
  const ts = Date.parse(publishedAt);
  if (!Number.isFinite(ts)) return false;
  return now - ts <= hours * 3_600_000;
}

const val = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) ? v : -1;
const time = (v: string | null | undefined) => {
  const t = v ? Date.parse(v) : 0;
  return Number.isFinite(t) ? t : 0;
};

export function sortTrendFeed(items: readonly TrendFeedItem[], sort: string): TrendFeedItem[] {
  return items.slice().sort((a, b) => {
    if (sort === "velocity")
      return val(b.velocity_per_hour) - val(a.velocity_per_hour) || val(b.views) - val(a.views);
    if (sort === "views") return val(b.views) - val(a.views);
    if (sort === "engagement")
      return val(b.engagement_rate) - val(a.engagement_rate) || val(b.views) - val(a.views);
    if (sort === "recent") return time(b.published_at) - time(a.published_at) || b.id - a.id;
    return val(b.outlier_ratio) - val(a.outlier_ratio) || val(b.views) - val(a.views);
  });
}

/** Сначала фильтр по всем выбранным условиям, затем сортировка. */
export function applyTrendFeedQuery(
  items: readonly TrendFeedItem[],
  q: TrendsFeedQuery,
  now = Date.now(),
): TrendFeedItem[] {
  const filtered = items.filter((it) => {
    if (!it) return false;
    if (!trendWithinPeriod(it.published_at, q.period, now)) return false;
    if (q.platform !== "all" && it.platform !== q.platform) return false;
    if (q.niche && q.niche !== "all" && q.niche !== "for_me" && it.niche !== q.niche) return false;
    if (q.language !== "all" && it.language !== q.language) return false;
    if (q.audienceTier !== "all" && it.audience_tier !== q.audienceTier) return false;
    if (q.duration !== "all" && it.duration_bucket !== q.duration) return false;
    if (q.minOutlier !== null && (it.outlier_ratio ?? 0) < q.minOutlier) return false;
    return true;
  });
  return sortTrendFeed(filtered, q.sort);
}

export const TREND_FACTS_RULE_RU =
  "Цифры, проценты и статистику бери только из моих подтверждённых данных или с указанием источника. Если данных нет, не придумывай их и явно отметь «[нет данных - подставь свою цифру]».";
export const TREND_FACTS_RULE_EN =
  'Use numbers, percentages and statistics only from my confirmed data or with a named source. If there is no data, do not invent it and mark it explicitly as "[no data - add your own number]".';

const REPLACEMENTS: Array<[RegExp, string]> = [
  [/третья встречается у 90%/g, "третью часто не замечают"],
  [/#3 hits 90% of people/g, "#3 is easy to miss"],
  [/через 14 дней стало/g, "через [срок] стало"],
  [/14 days later reached/g, "[timeframe] later reached"],
  [
    /с которой половина аудитории захочет поспорить/g,
    "с которой часть аудитории захочет поспорить",
  ],
  [
    /A stance half the audience will want to debate/g,
    "A stance part of the audience will want to debate",
  ],
];

const RU_TERMS: Array<[RegExp, string]> = [
  [/POV: закулисье/g, "Взгляд изнутри: закулисье"],
  [/POV: как/g, "Изнутри: как"],
  [/заголовок POV/g, "заголовок от первого лица"],
  [/\bPOV\b/g, "взгляд изнутри"],
  [/инсайт/g, "вывод"],
];

function cleanTemplateText(text: string, ru: boolean): string {
  let out = String(text ?? "").replace(/[\u2013\u2014]/g, "-");
  for (const [re, to] of REPLACEMENTS) out = out.replace(re, to);
  // Любой оставшийся процент без источника заменяем местом под подтверждённую цифру.
  out = out.replace(/\d+(?:[.,]\d+)?\s?%/g, ru ? "[подтверждённая цифра]" : "[confirmed number]");
  if (ru) for (const [re, to] of RU_TERMS) out = out.replace(re, to);
  return out;
}

function cleanBeats(beats: TrendTemplateBeat[] | undefined, ru: boolean): TrendTemplateBeat[] {
  return (Array.isArray(beats) ? beats : []).map((b) => ({
    ...b,
    label: cleanTemplateText(b.label, ru),
    detail: cleanTemplateText(b.detail, ru),
  }));
}

export function sanitizeTrendTemplate(tpl: TrendTemplate): TrendTemplate {
  const ru = (s: string) => cleanTemplateText(s, true);
  const en = (s: string) => cleanTemplateText(s, false);
  const promptRu = ru(tpl.prompt_template);
  const promptEn = en(tpl.prompt_template_en);
  return {
    ...tpl,
    title: ru(tpl.title),
    title_en: en(tpl.title_en),
    category: ru(tpl.category),
    category_en: en(tpl.category_en),
    hook_pattern: ru(tpl.hook_pattern),
    hook_pattern_en: en(tpl.hook_pattern_en),
    structure: {
      ru: cleanBeats(tpl.structure?.ru, true),
      en: cleanBeats(tpl.structure?.en, false),
    },
    prompt_template: promptRu.includes(TREND_FACTS_RULE_RU)
      ? promptRu
      : promptRu + " " + TREND_FACTS_RULE_RU,
    prompt_template_en: promptEn.includes(TREND_FACTS_RULE_EN)
      ? promptEn
      : promptEn + " " + TREND_FACTS_RULE_EN,
  };
}

export type TrendBreakdownScene = {
  startSec: number;
  endSec: number;
  frame: string;
  onScreenText: string;
};

export type TrendBreakdown = {
  hookVisual: string;
  hookSpeech: string;
  hookWhy: string;
  pacing: string;
  structure: string;
  scenes: TrendBreakdownScene[];
  durationSec: number;
  cuts: number;
  avgShotSec: number;
  framesAnalyzed: number;
  transcript: string;
  wordsPerMinute: number | null;
};

export type TrendBreakdownError =
  "invalid_url" | "download_failed" | "unavailable" | "no_credits" | "subscription" | "failed";

export type TrendBreakdownResponse =
  | { ok: true; breakdown: TrendBreakdown; cached: boolean; credits: number }
  | { ok: false; error: TrendBreakdownError }
  | { ok: false; pending: true };

/** Каноническая ссылка на ролик Instagram или TikTok, иначе null. */
export function trendVideoUrl(
  raw: string | null | undefined,
): { platform: "instagram" | "tiktok"; url: string } | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (host === "instagram.com") {
    const m = /^\/(?:[A-Za-z0-9._]+\/)?(reel|reels|p)\/([A-Za-z0-9_-]{5,40})(?:\/|$)/.exec(
      u.pathname,
    );
    if (!m) return null;
    return {
      platform: "instagram",
      url: "https://www.instagram.com/" + (m[1] === "p" ? "p" : "reel") + "/" + m[2] + "/",
    };
  }
  if (host === "tiktok.com") {
    const m = /^\/@([A-Za-z0-9._]{1,40})\/video\/(\d{8,25})(?:\/|$)/.exec(u.pathname);
    if (!m) return null;
    return { platform: "tiktok", url: "https://www.tiktok.com/@" + m[1] + "/video/" + m[2] };
  }
  return null;
}

const str = (v: unknown, max = 600) =>
  typeof v === "string"
    ? v
        .replace(/[\u2013\u2014]/g, "-")
        .trim()
        .slice(0, max)
    : "";

export function normalizeTrendBreakdown(
  raw: unknown,
  media: { durationSec: number; cutTimestamps: number[]; frames: number; transcript: string },
): TrendBreakdown | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const durationSec = Math.max(0, Math.round(media.durationSec * 10) / 10);
  const scenes: TrendBreakdownScene[] = (Array.isArray(o["scenes"]) ? o["scenes"] : [])
    .slice(0, 12)
    .map((s) => {
      const it = s && typeof s === "object" ? (s as Record<string, unknown>) : {};
      const a = Number(it["startSec"]);
      const b = Number(it["endSec"]);
      const startSec = Number.isFinite(a)
        ? Math.max(0, Math.min(durationSec, Math.round(a * 10) / 10))
        : 0;
      const endSec = Number.isFinite(b)
        ? Math.max(startSec, Math.min(durationSec, Math.round(b * 10) / 10))
        : startSec;
      return {
        startSec,
        endSec,
        frame: str(it["frame"], 300),
        onScreenText: str(it["onScreenText"], 200),
      };
    })
    .filter((s) => s.frame);
  const hookVisual = str(o["hookVisual"]);
  const pacing = str(o["pacing"]);
  if (!hookVisual && !pacing && scenes.length === 0) return null;
  const cuts = media.cutTimestamps.length;
  const transcript = str(media.transcript, 2000);
  const words = transcript ? transcript.split(/\s+/).filter(Boolean).length : 0;
  return {
    hookVisual,
    hookSpeech: transcript ? str(o["hookSpeech"]) : "",
    hookWhy: str(o["hookWhy"]),
    pacing,
    structure: str(o["structure"]),
    scenes,
    durationSec,
    cuts,
    avgShotSec: durationSec > 0 ? Math.round((durationSec / (cuts + 1)) * 10) / 10 : 0,
    framesAnalyzed: media.frames,
    transcript,
    wordsPerMinute: words > 0 && durationSec > 0 ? Math.round((words / durationSec) * 60) : null,
  };
}

/** Текст разбора, который уходит вместе с запросом в OKI. */
export function trendBreakdownContext(b: TrendBreakdown, en: boolean): string {
  const lines = [
    en ? "Actual frame analysis of the video:" : "Фактический разбор кадров ролика:",
    b.hookVisual ? (en ? "Hook visuals: " : "Хук в кадре: ") + b.hookVisual : "",
    b.hookSpeech ? (en ? "Hook speech: " : "Речь в хуке: ") + b.hookSpeech : "",
    b.pacing ? (en ? "Pacing: " : "Темп: ") + b.pacing : "",
    (en ? "Cuts: " : "Склеек: ") +
      b.cuts +
      (en ? ", average shot " : ", средний план ") +
      b.avgShotSec +
      (en ? " s" : " с"),
    b.structure ? (en ? "Structure: " : "Структура: ") + b.structure : "",
    ...b.scenes
      .slice(0, 8)
      .map(
        (s) =>
          s.startSec +
          "-" +
          s.endSec +
          (en ? " s: " : " с: ") +
          s.frame +
          (s.onScreenText ? " | " + s.onScreenText : ""),
      ),
  ];
  return lines.filter(Boolean).join("\n");
}
