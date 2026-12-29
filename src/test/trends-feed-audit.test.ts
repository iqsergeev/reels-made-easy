import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrendFeedItem, TrendTemplate } from "@/lib/trends.server";
import {
  TREND_FACTS_RULE_EN,
  TREND_FACTS_RULE_RU,
  applyTrendFeedQuery,
  normalizeTrendBreakdown,
  sanitizeTrendTemplate,
  trendVideoUrl,
  type TrendsFeedQuery,
} from "@/lib/trends-feed";

const NOW = Date.parse("2026-12-29T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

function item(id: number, p: Partial<TrendFeedItem>): TrendFeedItem {
  return {
    id,
    account_id: 1,
    account_handle: "a" + id,
    platform: "instagram",
    url: "https://www.instagram.com/reel/ABCDE" + id + "/",
    caption: "",
    media_type: "video",
    duration_sec: 20,
    published_at: daysAgo(1),
    thumbnail_url: null,
    views: 1000,
    likes: 10,
    comments: 1,
    shares: null,
    saves: null,
    outlier_ratio: 3,
    velocity_per_hour: 10,
    engagement_rate: 2,
    niche: "real_estate",
    language: "ru",
    duration_bucket: "medium",
    audience_tier: "mid",
    ...p,
  };
}

const base: TrendsFeedQuery = {
  platform: "all",
  sort: "views",
  niche: "real_estate",
  language: "ru",
  period: "7d",
  audienceTier: "all",
  duration: "all",
  minOutlier: null,
};

const reported = [
  item(1, { views: 24_600, published_at: daysAgo(10) }),
  item(2, { views: 186_400, published_at: daysAgo(79) }),
  item(3, { views: 118_300, published_at: daysAgo(47) }),
  item(4, { views: 23_300, published_at: daysAgo(42) }),
];

describe("trend feed filters and sorting", () => {
  it("does not show older videos for a 7 day period and sorts wider periods by views", () => {
    expect(applyTrendFeedQuery(reported, base, NOW)).toEqual([]);
    expect(applyTrendFeedQuery(reported, { ...base, period: "30d" }, NOW).map((i) => i.id)).toEqual(
      [1],
    );
    expect(applyTrendFeedQuery(reported, { ...base, period: "90d" }, NOW).map((i) => i.id)).toEqual(
      [2, 3, 1, 4],
    );
  });

  it("drops videos without a publication date unless the period is all time", () => {
    const list = [item(1, { published_at: null })];
    expect(applyTrendFeedQuery(list, base, NOW)).toEqual([]);
    expect(applyTrendFeedQuery(list, { ...base, period: "all" }, NOW)).toHaveLength(1);
  });

  it("filters and then sorts for every combination", () => {
    const list: TrendFeedItem[] = [];
    let id = 0;
    for (const platform of ["instagram", "tiktok"] as const)
      for (const language of ["ru", "en"])
        for (const niche of ["real_estate", "auto"])
          for (const age of [0.5, 3, 12, 40, 120]) {
            id++;
            list.push(
              item(id, {
                platform,
                language,
                niche,
                published_at: daysAgo(age),
                views: (id * 7919) % 100_000,
                outlier_ratio: (id * 13) % 20,
                velocity_per_hour: (id * 31) % 500,
                engagement_rate: id % 4 === 0 ? null : (id * 17) % 9,
                duration_bucket: id % 2 ? "short" : "medium",
                audience_tier: id % 3 ? "mid" : "micro",
              }),
            );
          }
    const hours: Record<string, number> = { "24h": 24, "7d": 168, "30d": 720, "90d": 2160 };
    const key: Record<string, (i: TrendFeedItem) => number> = {
      views: (i) => i.views ?? -1,
      outlier: (i) => i.outlier_ratio ?? -1,
      velocity: (i) => i.velocity_per_hour ?? -1,
      engagement: (i) => i.engagement_rate ?? -1,
      recent: (i) => Date.parse(i.published_at!),
    };
    let combos = 0;
    for (const platform of ["all", "instagram", "tiktok"])
      for (const language of ["all", "ru", "en"])
        for (const niche of ["all", "real_estate"])
          for (const period of ["24h", "7d", "30d", "90d", "all"])
            for (const sort of Object.keys(key))
              for (const extra of [{}, { duration: "short", audienceTier: "mid", minOutlier: 3 }]) {
                const q = { ...base, platform, language, niche, period, sort, ...extra };
                const out = applyTrendFeedQuery(list, q, NOW);
                combos++;
                const expected = list.filter(
                  (i) =>
                    (platform === "all" || i.platform === platform) &&
                    (language === "all" || i.language === language) &&
                    (niche === "all" || i.niche === niche) &&
                    (period === "all" ||
                      NOW - Date.parse(i.published_at!) <= hours[period]! * 3_600_000) &&
                    (q.duration === "all" || i.duration_bucket === q.duration) &&
                    (q.audienceTier === "all" || i.audience_tier === q.audienceTier) &&
                    (q.minOutlier === null || (i.outlier_ratio ?? 0) >= q.minOutlier),
                );
                expect(out.length).toBe(expected.length);
                for (let k = 1; k < out.length; k++) {
                  expect(key[sort]!(out[k - 1]!)).toBeGreaterThanOrEqual(key[sort]!(out[k]!));
                }
              }
    expect(combos).toBe(900);
  });
});

describe("repeat trend templates", () => {
  const tpl: TrendTemplate = {
    id: 3,
    slug: "three-costly-mistakes",
    title: "3 ошибки, которые съедают результат",
    title_en: "3 costly mistakes",
    platform: "tiktok",
    category: "Экспертность",
    category_en: "Authority",
    duration_label: "30-45 сек",
    hook_pattern:
      "Если у тебя не получается [цель], проверь эти 3 ошибки - третья встречается у 90%",
    hook_pattern_en:
      "If you still struggle with [goal], check these 3 mistakes - #3 hits 90% of people",
    structure: {
      ru: [{ time: "0-3 сек", label: "POV", detail: "Рост на 45%" }],
      en: [{ time: "0-3s", label: "Hook", detail: "Up 45%" }],
    },
    prompt_template: "Собери сценарий.",
    prompt_template_en: "Build a script.",
  };

  it("removes unsourced percentages and requires confirmed numbers", () => {
    const out = sanitizeTrendTemplate(tpl);
    expect(JSON.stringify(out)).not.toMatch(/\d%/);
    expect(out.hook_pattern).toContain("третью часто не замечают");
    expect(out.structure.ru[0]!.label).not.toContain("POV");
    expect(out.structure.ru[0]!.detail).toContain("[подтверждённая цифра]");
    expect(out.prompt_template).toContain(TREND_FACTS_RULE_RU);
    expect(out.prompt_template_en).toContain(TREND_FACTS_RULE_EN);
    expect(sanitizeTrendTemplate(out).prompt_template).toBe(out.prompt_template);
  });
});

describe("trend breakdown", () => {
  it("accepts only Instagram and TikTok video links", () => {
    expect(trendVideoUrl("https://www.instagram.com/reel/ABCDE123/?igsh=1")?.url).toBe(
      "https://www.instagram.com/reel/ABCDE123/",
    );
    expect(trendVideoUrl("https://www.tiktok.com/@user/video/7312345678901234567")?.platform).toBe(
      "tiktok",
    );
    expect(trendVideoUrl("https://example.com/reel/ABCDE123")).toBeNull();
    expect(trendVideoUrl("https://www.tiktok.com/@user")).toBeNull();
  });

  it("computes pacing from real cuts and leaves missing data empty", () => {
    const b = normalizeTrendBreakdown(
      {
        hookVisual: "Крупный план",
        hookSpeech: "Привет",
        pacing: "",
        scenes: [{ startSec: 0, endSec: 3, frame: "Лицо", onScreenText: "" }],
      },
      { durationSec: 12, cutTimestamps: [3, 6, 9], frames: 10, transcript: "" },
    )!;
    expect(b.cuts).toBe(3);
    expect(b.avgShotSec).toBe(3);
    expect(b.hookSpeech).toBe("");
    expect(b.wordsPerMinute).toBeNull();
    expect(
      normalizeTrendBreakdown({}, { durationSec: 5, cutTimestamps: [], frames: 8, transcript: "" }),
    ).toBeNull();
  });
});

const mocks = vi.hoisted(() => ({
  gate: vi.fn(),
  charge: vi.fn(),
  extract: vi.fn(),
  vision: vi.fn(),
}));
vi.mock("@/lib/oki-billing.server", () => ({
  okiCreditsGate: mocks.gate,
  chargeAiUsage: mocks.charge,
}));
vi.mock("@/lib/ai-client.server", () => ({
  assertOkiPaid: async () => undefined,
  OkiNotPaidError: class extends Error {},
}));
vi.mock("@/lib/reel-link-prompt.server", () => ({
  extractTrendMedia: mocks.extract,
  transcribeTrendAudio: async () => "раз два три",
}));
vi.mock("@/lib/openai-client.server", () => ({ openaiResponsesText: mocks.vision }));
vi.mock("@/lib/ai-model-call.server", () => ({ stripJsonFence: (s: string) => s }));

describe("breakdownTrendVideo", () => {
  const url = "https://www.instagram.com/reel/ABCDE123/";
  const media = {
    frames: ["data:x"],
    timestamps: [0.5],
    cutTimestamps: [2],
    durationSec: 10,
    caption: "",
    hasFace: false,
    audioBuffer: Buffer.from("a"),
    source: "embed",
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    (await import("@/lib/trend-breakdown.server")).__resetTrendBreakdownCache();
    mocks.gate.mockResolvedValue({ ok: true, admin: true, balance: 5, account: null });
    mocks.charge.mockResolvedValue({ credits: 1, balance: 4 });
    mocks.extract.mockResolvedValue({ ok: true, media });
    mocks.vision.mockResolvedValue(
      JSON.stringify({
        hookVisual: "Кадр",
        hookSpeech: "раз",
        hookWhy: "x",
        pacing: "быстро",
        structure: "y",
        scenes: [],
      }),
    );
  });

  it("charges once after success, including admins, and reuses the result", async () => {
    const { breakdownTrendVideo } = await import("@/lib/trend-breakdown.server");
    const a = await breakdownTrendVideo({ userId: "u1", url, lang: "ru" });
    expect(a).toMatchObject({ ok: true, cached: false, credits: 1 });
    expect(mocks.charge).toHaveBeenCalledTimes(1);
    expect(mocks.charge.mock.calls[0]![0].billableKinds).toEqual(["trend-breakdown"]);
    const b = await breakdownTrendVideo({ userId: "u1", url, lang: "ru" });
    expect(b).toMatchObject({ ok: true, cached: true, credits: 0 });
    expect(mocks.charge).toHaveBeenCalledTimes(1);
  });

  it("does not charge on failure or without credits", async () => {
    const { breakdownTrendVideo } = await import("@/lib/trend-breakdown.server");
    mocks.extract.mockResolvedValueOnce({ ok: false, error: "download_failed" });
    expect(await breakdownTrendVideo({ userId: "u1", url, lang: "ru" })).toEqual({
      ok: false,
      error: "download_failed",
    });
    mocks.vision.mockResolvedValueOnce("{}");
    expect(await breakdownTrendVideo({ userId: "u1", url, lang: "ru" })).toEqual({
      ok: false,
      error: "failed",
    });
    mocks.gate.mockResolvedValueOnce({ ok: false, reason: "no_credits", balance: 0 });
    expect(await breakdownTrendVideo({ userId: "u1", url, lang: "ru" })).toEqual({
      ok: false,
      error: "no_credits",
    });
    expect(mocks.charge).not.toHaveBeenCalled();
  });
});
