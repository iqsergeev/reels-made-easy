import { describe, expect, it, vi } from "vitest";
import { buildStats, type PublishedPost, type StatsAccount } from "@/lib/stats";
import {
  loadAccountAnalyticsPosts,
  mergeAccountAnalyticsPosts,
  parseAccountAnalyticsPosts,
  type CachedRow,
} from "@/lib/stats.server";
import { checkStatsAccess, resolveGetStats } from "@/lib/stats.functions";

const NOW = new Date("2026-12-19T12:00:00Z");

describe("parseAccountAnalyticsPosts", () => {
  it("parses Instagram and TikTok posts, skips stories and extracts metrics + code words", () => {
    const igPosts = parseAccountAnalyticsPosts(
      {
        posts: [
          {
            _id: "z-1",
            platform: "instagram",
            platformPostId: "ig-100",
            publishedAt: "2026-12-18T10:00:00Z",
            content: "Напиши «ГАЙД» в комментариях - пришлю инструкцию",
            mediaType: "REEL",
            analytics: { views: 4200, comments: 31, igReelsAvgWatchTime: 6500 },
          },
          {
            _id: "z-story",
            platform: "instagram",
            platformPostId: "ig-story",
            publishedAt: "2026-12-18T11:00:00Z",
            mediaType: "STORY",
            analytics: { views: 900, comments: 0 },
          },
          {
            _id: "z-1",
            platform: "instagram",
            platformPostId: "ig-100",
            publishedAt: "2026-12-18T10:00:00Z",
            analytics: { views: 4200, comments: 31 },
          },
        ],
      },
      { id: "acc-ig", platform: "instagram" },
    );

    expect(igPosts).toHaveLength(1);
    expect(igPosts[0]).toMatchObject({
      id: "z-1",
      zernioPostId: "z-1",
      platformPostId: "ig-100",
      platform: "instagram",
      accountId: "acc-ig",
      views: 4200,
      comments: 31,
      avgWatchMs: 6500,
      codeWord: "ГАЙД",
    });

    const ttPosts = parseAccountAnalyticsPosts(
      {
        posts: [
          {
            postId: "z-tt-1",
            publishedAt: "2026-12-17T09:00:00Z",
            platformAnalytics: [
              {
                platform: "tiktok",
                platformPostId: "tt-555",
                analytics: { views: 10000, comments: 50, completionRate: 0.35 },
              },
            ],
          },
        ],
      },
      { id: "acc-tt", platform: "tiktok" },
    );
    expect(ttPosts).toHaveLength(1);
    expect(ttPosts[0]).toMatchObject({
      id: "z-tt-1",
      platform: "tiktok",
      views: 10000,
      comments: 50,
      completionRate: 0.35,
    });
  });
});

describe("mergeAccountAnalyticsPosts", () => {
  it("deduplicates by zernioPostId and platformPostId without double counting and preserves Inbox code words", () => {
    const localPosts: PublishedPost[] = [
      { zernioPostId: "z-local-1", platform: "instagram", publishedAt: "2026-12-18T10:00:00Z", accountId: "acc-ig" },
      { zernioPostId: "z-local-2", platform: "instagram", publishedAt: "2026-12-17T10:00:00Z", accountId: "acc-ig" },
    ];
    const localRows: CachedRow[] = [
      {
        zernio_post_id: "z-local-1",
        platform: "instagram",
        published_at: "2026-12-18T10:00:00Z",
        platform_post_id: "ig-p1",
        account_id: "acc-ig",
        code_word: "ГАЙД",
        views: 1000,
        comments: 10,
        completion_rate: null,
        avg_watch_ms: null,
        code_word_comments: 4,
        analytics_state: "ok",
        comments_state: "ok",
        fetched_at: NOW.toISOString(),
      },
      {
        zernio_post_id: "z-local-2",
        platform: "instagram",
        published_at: "2026-12-17T10:00:00Z",
        platform_post_id: "ig-p2",
        account_id: "acc-ig",
        code_word: null,
        views: null,
        comments: null,
        completion_rate: null,
        avg_watch_ms: null,
        code_word_comments: null,
        analytics_state: "pending",
        comments_state: "unavailable",
        fetched_at: NOW.toISOString(),
      },
    ];

    const accountPosts = [
      // Duplicate of z-local-1 by zernioPostId
      {
        id: "z-local-1",
        zernioPostId: "z-local-1",
        platformPostId: "ig-p1",
        platform: "instagram" as const,
        accountId: "acc-ig",
        publishedAt: "2026-12-18T10:00:00Z",
        views: 1000,
        comments: 10,
        completionRate: null,
        avgWatchMs: null,
        codeWord: "ГАЙД",
      },
      // Duplicate of z-local-2 by platformPostId (different external id) -> enriches pending local row
      {
        id: "ext-alias-2",
        zernioPostId: "ext-alias-2",
        platformPostId: "ig-p2",
        platform: "instagram" as const,
        accountId: "acc-ig",
        publishedAt: "2026-12-17T10:00:00Z",
        views: 2500,
        comments: 15,
        completionRate: null,
        avgWatchMs: 5000,
        codeWord: null,
      },
      // Brand new external post in current 7d window
      {
        id: "ext-3",
        zernioPostId: "ext-3",
        platformPostId: "ig-p3",
        platform: "instagram" as const,
        accountId: "acc-ig",
        publishedAt: "2026-12-16T10:00:00Z",
        views: 3000,
        comments: 20,
        completionRate: null,
        avgWatchMs: null,
        codeWord: null,
      },
      // Brand new external post in previous 7d window (for delta)
      {
        id: "ext-prev",
        zernioPostId: "ext-prev",
        platformPostId: "ig-prev",
        platform: "instagram" as const,
        accountId: "acc-ig",
        publishedAt: "2026-12-10T10:00:00Z",
        views: 1500,
        comments: 5,
        completionRate: null,
        avgWatchMs: null,
        codeWord: null,
      },
    ];

    const merged = mergeAccountAnalyticsPosts({ localPosts, localRows, accountPosts, now: NOW });
    expect(merged.posts).toHaveLength(4); // 2 local + 2 unique external (no duplicates!)

    const stats = buildStats({ periodDays: 7, now: NOW, posts: merged.posts, rows: merged.rows });
    expect(stats.posts.total).toEqual({ current: 3, previous: 1 });
    expect(stats.views.total).toEqual({ current: 6500, previous: 1500 });
    expect(stats.comments.total).toEqual({ current: 45, previous: 5 });
    expect(stats.codeWords.total.current).toBe(4);
    expect(stats.sources.analytics).toBe("ok");
  });
});

describe("loadAccountAnalyticsPosts", () => {
  it("handles 402 not_connected and network errors gracefully without throwing", async () => {
    const accounts: StatsAccount[] = [
      { id: "acc-1", platform: "instagram", username: "a1", primary: true },
      { id: "acc-2", platform: "tiktok", username: "a2", primary: true },
    ];
    const listFn = vi.fn().mockResolvedValueOnce({
      status: 402,
      body: { code: "analytics_addon_required" },
    });
    const res = await loadAccountAnalyticsPosts({
      key: "k",
      accounts,
      fromDate: "2026-12-01",
      listFn,
    });
    expect(res.posts).toEqual([]);
    expect(res.states).toEqual(["not_connected", "not_connected"]);
    // Stopped calling Zernio for second account once 402 returned
    expect(listFn).toHaveBeenCalledTimes(1);

    const listErr = vi.fn().mockRejectedValue(new Error("timeout"));
    const resErr = await loadAccountAnalyticsPosts({
      key: "k",
      accounts: [accounts[0]!],
      fromDate: "2026-12-01",
      listFn: listErr,
    });
    expect(resErr.posts).toEqual([]);
    expect(resErr.states).toEqual(["unavailable"]);
  });
});

describe("getStats subscription access & Zernio integration", () => {
  it("blocks free users with subscription_required without touching Zernio API", async () => {
    const getZernioKey = vi.fn();
    const loadAccountAnalytics = vi.fn();
    const loadPublishedPosts = vi.fn();

    const res = await resolveGetStats(
      {
        now: NOW,
        hasAccess: async () => false,
        loadPublishedPosts,
        loadAccounts: async () => [],
        loadStatsRows: async () => [],
        getZernioKey,
        refreshStaleStats: async () => [],
        loadAccountAnalyticsPosts: loadAccountAnalytics,
      },
      { userId: "free-user", periodDays: 7 },
    );

    expect(res).toEqual({ ok: false, error: "subscription_required" });
    expect(loadPublishedPosts).not.toHaveBeenCalled();
    expect(getZernioKey).not.toHaveBeenCalled();
    expect(loadAccountAnalytics).not.toHaveBeenCalled();
  });

  it("allows subscribed users and merges account analytics posts for selected accountId", async () => {
    const accounts: StatsAccount[] = [
      { id: "acc-ig", platform: "instagram", username: "author_ig", primary: true },
      { id: "acc-tt", platform: "tiktok", username: "author_tt", primary: true },
    ];
    const loadAccountAnalytics = vi.fn().mockResolvedValue({
      posts: [
        {
          id: "ext-tt-1",
          zernioPostId: "ext-tt-1",
          platformPostId: "tt-1",
          platform: "tiktok" as const,
          accountId: "acc-tt",
          publishedAt: "2026-12-18T12:00:00Z",
          views: 8400,
          comments: 22,
          completionRate: 0.5,
          avgWatchMs: null,
          codeWord: null,
        },
      ],
    });

    const res = await resolveGetStats(
      {
        now: NOW,
        hasAccess: async () => true,
        loadPublishedPosts: async () => [],
        loadAccounts: async () => accounts,
        loadStatsRows: async () => [],
        getZernioKey: async () => "test-key",
        refreshStaleStats: async () => [],
        loadAccountAnalyticsPosts: loadAccountAnalytics,
      },
      { userId: "paid-user", periodDays: 7, accountId: "acc-tt" },
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.accountId).toBe("acc-tt");
      expect(res.views.total.current).toBe(8400);
      expect(res.comments.total.current).toBe(22);
      expect(res.funnel.tiktok.watched).toBe(4200);
    }
    expect(loadAccountAnalytics).toHaveBeenCalledWith(
      expect.objectContaining({
        accounts: [accounts[1]],
      }),
    );
  });

  it("checkStatsAccess allows active subscription and admin, blocks expired/free user", async () => {
    const fakeDb = (profile: Record<string, unknown> | null, isAdmin: boolean) => ({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: table === "profiles" ? profile : { is_admin: isAdmin, reach_reels: false },
              error: null,
            }),
          }),
        }),
      }),
    });

    expect(
      await checkStatsAccess(
        fakeDb({ subscription_status: "active", subscription_expires_at: "2027-01-01T00:00:00Z" }, false) as never,
        "u-sub",
        NOW,
      ),
    ).toBe(true);

    expect(
      await checkStatsAccess(
        fakeDb({ subscription_status: "inactive", subscription_expires_at: null }, true) as never,
        "u-admin",
        NOW,
      ),
    ).toBe(true);

    expect(
      await checkStatsAccess(
        fakeDb({ subscription_status: "inactive", subscription_expires_at: null }, false) as never,
        "u-free",
        NOW,
      ),
    ).toBe(false);
  });
});
