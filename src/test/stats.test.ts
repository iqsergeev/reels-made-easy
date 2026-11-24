import { describe, expect, it } from "vitest";
import {
  buildStats,
  codeWordFromCaption,
  commentHasCodeWord,
  deltaPercent,
  isStale,
  parseStatsPeriod,
  sourceStatus,
  stepShare,
  type PostStatsRow,
  type PublishedPost,
} from "@/lib/stats";
import { zernioMetricsState } from "@/lib/zernio.server";

const NOW = new Date("2026-11-25T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86400000).toISOString();

function row(
  over: Partial<PostStatsRow> & Pick<PostStatsRow, "zernio_post_id" | "platform">,
): PostStatsRow {
  return {
    published_at: null,
    code_word: null,
    views: null,
    comments: null,
    completion_rate: null,
    avg_watch_ms: null,
    code_word_comments: null,
    analytics_state: "ok",
    comments_state: "ok",
    fetched_at: NOW.toISOString(),
    ...over,
  };
}

describe("stats rules", () => {
  it("parses period with a safe default", () => {
    expect(parseStatsPeriod(30)).toBe(30);
    expect(parseStatsPeriod(5)).toBe(7);
    expect(parseStatsPeriod(undefined)).toBe(7);
  });

  it("delta is null without a base", () => {
    expect(deltaPercent(150, 100)).toBe(50);
    expect(deltaPercent(50, 100)).toBe(-50);
    expect(deltaPercent(5, 0)).toBeNull();
    expect(deltaPercent(null, 10)).toBeNull();
  });

  it("finds the code word in a published caption", () => {
    expect(codeWordFromCaption("Текст\n\nНапиши «гайд» в комментариях - пришлю чек-лист")).toBe(
      "ГАЙД",
    );
    expect(codeWordFromCaption("Comment “GUIDE” - I'll send a list")).toBe("GUIDE");
    expect(codeWordFromCaption("Подпишись и сохрани")).toBe("");
  });

  it("matches the code word as a whole word, any case", () => {
    expect(commentHasCodeWord("гайд пожалуйста", "ГАЙД")).toBe(true);
    expect(commentHasCodeWord("ГАЙД!", "ГАЙД")).toBe(true);
    expect(commentHasCodeWord("гайдлайн", "ГАЙД")).toBe(false);
    expect(commentHasCodeWord("", "ГАЙД")).toBe(false);
  });

  it("cache is stale after an hour", () => {
    expect(isStale(undefined, NOW)).toBe(true);
    expect(isStale({ fetched_at: new Date(NOW.getTime() - 30 * 60000).toISOString() }, NOW)).toBe(
      false,
    );
    expect(isStale({ fetched_at: new Date(NOW.getTime() - 61 * 60000).toISOString() }, NOW)).toBe(
      true,
    );
  });

  it("source status prefers ok, then the most common state", () => {
    expect(sourceStatus([])).toBe("none");
    expect(sourceStatus(["not_connected", "ok"])).toBe("ok");
    expect(sourceStatus(["not_connected", "not_connected", "pending"])).toBe("not_connected");
  });

  it("maps Zernio add-on errors to not_connected", () => {
    expect(zernioMetricsState(402, { code: "analytics_addon_required" })).toBe("not_connected");
    expect(zernioMetricsState(403, { code: "INBOX_REQUIRED" })).toBe("not_connected");
    expect(zernioMetricsState(202, {})).toBe("pending");
    expect(zernioMetricsState(500, {})).toBe("unavailable");
    expect(zernioMetricsState(200, {})).toBe("ok");
  });

  it("step share is relative to views", () => {
    expect(stepShare(25, 100)).toBe(25);
    expect(stepShare(null, 100)).toBeNull();
    expect(stepShare(5, 0)).toBeNull();
  });
});

describe("buildStats", () => {
  const posts: PublishedPost[] = [
    { zernioPostId: "a", platform: "instagram", publishedAt: daysAgo(1) },
    { zernioPostId: "a", platform: "tiktok", publishedAt: daysAgo(1) },
    { zernioPostId: "b", platform: "instagram", publishedAt: daysAgo(10) },
  ];

  it("returns no data, not zeros, when Zernio add-ons are missing", () => {
    const rows = posts.map((p) =>
      row({
        zernio_post_id: p.zernioPostId,
        platform: p.platform,
        analytics_state: "not_connected",
        comments_state: "not_connected",
      }),
    );
    const s = buildStats({ periodDays: 7, now: NOW, posts, rows });
    expect(s.sources).toEqual({ analytics: "not_connected", comments: "not_connected" });
    expect(s.views.total).toEqual({ current: null, previous: null });
    expect(s.codeWords.total.current).toBeNull();
    expect(s.comments.byPlatform.tiktok.current).toBeNull();
    expect(s.funnel.total).toEqual({ views: null, watched: null, codeWords: null, comments: null });
    // Число вышедших роликов - реальное, из базы.
    expect(s.posts.total).toEqual({ current: 2, previous: 1 });
    expect(s.posts.byPlatform.instagram).toEqual({ current: 1, previous: 1 });
  });

  it("sums real metrics, compares periods and builds the funnel", () => {
    const rows = [
      row({
        zernio_post_id: "a",
        platform: "instagram",
        views: 1000,
        comments: 40,
        code_word: "ГАЙД",
        code_word_comments: 12,
      }),
      row({
        zernio_post_id: "a",
        platform: "tiktok",
        views: 500,
        comments: 10,
        completion_rate: 0.3,
        code_word: "ГАЙД",
        code_word_comments: 3,
      }),
      row({
        zernio_post_id: "b",
        platform: "instagram",
        views: 750,
        comments: 20,
        code_word_comments: 0,
      }),
    ];
    const s = buildStats({ periodDays: 7, now: NOW, posts, rows });
    expect(s.views.total).toEqual({ current: 1500, previous: 750 });
    expect(s.views.byPlatform.tiktok).toEqual({ current: 500, previous: 0 });
    expect(s.codeWords.total.current).toBe(15);
    expect(s.comments.total).toEqual({ current: 50, previous: 20 });
    expect(s.funnel.tiktok).toEqual({ views: 500, watched: 150, codeWords: 3, comments: 10 });
    // Instagram досмотры не отдаёт.
    expect(s.funnel.instagram.watched).toBeNull();
    expect(s.funnel.total.watched).toBe(150);
  });

  it("shows zero when connected but nothing was published in the period", () => {
    const rows = [
      row({
        zernio_post_id: "b",
        platform: "instagram",
        views: 750,
        comments: 20,
        code_word_comments: 0,
      }),
    ];
    const s = buildStats({ periodDays: 7, now: NOW, posts: [posts[2]!], rows });
    expect(s.views.total).toEqual({ current: 0, previous: 750 });
  });

  it("reports none when nothing was ever published", () => {
    const s = buildStats({ periodDays: 30, now: NOW, posts: [], rows: [] });
    expect(s.sources.analytics).toBe("none");
    expect(s.views.total.current).toBeNull();
    expect(s.posts.total.current).toBe(0);
  });
});
