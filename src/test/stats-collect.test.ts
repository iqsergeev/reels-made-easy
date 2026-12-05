import { beforeEach, describe, expect, it, vi } from "vitest";

const metrics = vi.fn();
const comments = vi.fn();
vi.mock("@/lib/zernio.server", () => ({
  getPostDetails: vi.fn(async () => null),
  getPostMetrics: (...a: unknown[]) => metrics(...a),
  getPostCommentTexts: (...a: unknown[]) => comments(...a),
}));

import { collectAllStats } from "@/lib/stats.server";

const NOW = new Date("2026-12-05T19:00:00Z");

/** Минимальный клиент supabase: select/eq/not/gte/order/limit/in и upsert по таблицам. */
function fakeAdmin(tables: Record<string, Array<Record<string, unknown>>>) {
  const upserts: Array<Record<string, unknown>> = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
      not: (c: string) => ((rows = rows.filter((r) => r[c] !== null && r[c] !== undefined)), q),
      gte: () => q,
      order: () => q,
      limit: () => q,
      in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
      upsert: async (list: Array<Record<string, unknown>>) => (upserts.push(...list), { error: null }),
      then: (ok: (v: { data: unknown; error: null }) => unknown) => Promise.resolve({ data: rows, error: null }).then(ok),
    };
    return q;
  };
  return { admin: { from } as never, upserts };
}

const pub = (output_id: string, zernio_post_id: string, platform: string) => ({
  output_id,
  zernio_post_id,
  platform,
  status: "published",
  published_at: "2026-12-05T10:00:00Z",
  account_id: `acc-${platform}`,
});

describe("collectAllStats", () => {
  beforeEach(() => {
    metrics.mockReset();
    comments.mockReset();
  });

  it("без ключа ничего не делает", async () => {
    const { admin } = fakeAdmin({});
    expect(await collectAllStats({ admin, key: undefined, now: NOW })).toMatchObject({ users: 0, refreshed: 0 });
  });

  it("раскладывает ролики по пользователям и пишет метрики в кэш", async () => {
    metrics.mockResolvedValue({
      state: "ok",
      byPlatform: new Map([["instagram", { views: 120, comments: 3, completionRate: null, avgWatchMs: 7000 }]]),
    });
    comments.mockResolvedValue({ state: "ok", texts: ["РИЛС", "класс"] });
    const { admin, upserts } = fakeAdmin({
      reel_output_publications: [pub("o1", "z1", "instagram"), pub("o2", "z2", "instagram")],
      reel_batch_outputs: [
        { id: "o1", batch_id: "b1" },
        { id: "o2", batch_id: "b2" },
      ],
      reel_batches: [
        { id: "b1", user_id: "u1" },
        { id: "b2", user_id: "u2" },
      ],
      post_stats: [
        {
          zernio_post_id: "z1",
          platform: "instagram",
          platform_post_id: "ig1",
          account_id: "acc-instagram",
          code_word: "РИЛС",
          fetched_at: "2026-12-05T18:30:00Z",
        },
        {
          zernio_post_id: "z2",
          platform: "instagram",
          platform_post_id: "ig2",
          account_id: "acc-instagram",
          code_word: "РИЛС",
          fetched_at: "2026-12-05T10:00:00Z",
        },
      ],
    });
    const report = await collectAllStats({ admin, key: "k", now: NOW });
    // z1 обновлён полчаса назад - не трогаем; z2 старше часа - обновляем.
    expect(metrics).toHaveBeenCalledTimes(1);
    expect(report).toMatchObject({ users: 2, refreshed: 1, analytics: "ok", inbox: "ok" });
    expect(upserts).toEqual([
      expect.objectContaining({ zernio_post_id: "z2", user_id: "u2", views: 120, comments: 3, code_word_comments: 1 }),
    ]);
  });

  it("если источник не подключён, остальных пользователей в этом проходе не дёргает", async () => {
    metrics.mockResolvedValue({ state: "not_connected", byPlatform: new Map() });
    comments.mockResolvedValue({ state: "not_connected", texts: [] });
    const { admin, upserts } = fakeAdmin({
      reel_output_publications: [pub("o1", "z1", "instagram"), pub("o2", "z2", "tiktok")],
      reel_batch_outputs: [
        { id: "o1", batch_id: "b1" },
        { id: "o2", batch_id: "b2" },
      ],
      reel_batches: [
        { id: "b1", user_id: "u1" },
        { id: "b2", user_id: "u2" },
      ],
      post_stats: [
        { zernio_post_id: "z1", platform: "instagram", platform_post_id: "ig1", account_id: "a", fetched_at: "2026-12-01T00:00:00Z" },
        { zernio_post_id: "z2", platform: "tiktok", platform_post_id: "tt2", account_id: "b", fetched_at: "2026-12-01T00:00:00Z" },
      ],
    });
    const report = await collectAllStats({ admin, key: "k", now: NOW });
    expect(metrics).toHaveBeenCalledTimes(1);
    expect(comments).toHaveBeenCalledTimes(1);
    expect(report).toMatchObject({ users: 2, refreshed: 2, analytics: "not_connected", inbox: "not_connected" });
    expect(upserts.every((r) => r["analytics_state"] === "not_connected")).toBe(true);
  });
});
