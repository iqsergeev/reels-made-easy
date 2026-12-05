import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { StatsScreen } from "@/components/cabinet/StatsScreen";
import { buildStats } from "@/lib/stats";
import { CABINET_DICTS } from "@/lib/cabinet-i18n";

const NOW = new Date("2026-11-25T12:00:00Z");

describe("StatsScreen", () => {
  it("shows honest empty states and the real reel count", async () => {
    const posts = [
      { zernioPostId: "a", platform: "instagram" as const, publishedAt: "2026-11-24T10:00:00Z" },
    ];
    const rows = [
      {
        zernio_post_id: "a",
        platform: "instagram",
        published_at: null,
        code_word: null,
        views: null,
        comments: null,
        completion_rate: null,
        avg_watch_ms: null,
        code_word_comments: null,
        analytics_state: "not_connected",
        comments_state: "not_connected",
        fetched_at: NOW.toISOString(),
      },
    ];
    const load = vi
      .fn()
      .mockResolvedValue({ ok: true, ...buildStats({ periodDays: 7, now: NOW, posts, rows }) });
    render(<StatsScreen load={load} adminHints />);
    await waitFor(() => expect(screen.getByTestId("stats-views")).toBeInTheDocument());
    expect(load).toHaveBeenCalledWith(7);
    expect(screen.getByRole("heading", { level: 1, name: "Статистика" })).toBeInTheDocument();
    expect(screen.getByTestId("stats-note")).toHaveTextContent("пока не подключены");
    expect(screen.getByTestId("stats-note")).not.toHaveTextContent("скоро подключим");
    expect(screen.getByTestId("stats-codewords")).toHaveTextContent("Пока не подключено");
    // Прошлый период пустой: вместо «не с чем сравнить» прямо пишем, сколько было.
    expect(screen.getByText("за прошлые 7 дней было 0")).toBeInTheDocument();
    expect(screen.queryByText("не с чем сравнить")).toBeNull();
    expect(screen.getAllByText("Нет данных").length).toBeGreaterThan(3);
    expect(screen.getByTestId("stats-admin-hint")).toHaveTextContent("Analytics");
  });

  it("без adminHints подсказок админа нет", async () => {
    const load = vi.fn().mockResolvedValue({
      ok: true,
      ...buildStats({
        periodDays: 7,
        now: NOW,
        posts: [{ zernioPostId: "a", platform: "instagram" as const, publishedAt: "2026-11-24T10:00:00Z" }],
        rows: [
          {
            zernio_post_id: "a",
            platform: "instagram",
            published_at: null,
            code_word: null,
            views: null,
            comments: null,
            completion_rate: null,
            avg_watch_ms: null,
            code_word_comments: null,
            analytics_state: "not_connected",
            comments_state: "not_connected",
            fetched_at: NOW.toISOString(),
          },
        ],
      }),
    });
    render(<StatsScreen load={load} />);
    await waitFor(() => expect(screen.getByTestId("stats-views")).toBeInTheDocument());
    expect(screen.queryByTestId("stats-admin-hint")).toBeNull();
  });

  it("wraps period chips and account tabs so the screen can shrink to a phone width", async () => {
    const load = vi.fn().mockResolvedValue({
      ok: true,
      ...buildStats({
        periodDays: 7,
        now: NOW,
        posts: [
          { zernioPostId: "a", platform: "instagram" as const, publishedAt: "2026-11-24T10:00:00Z" },
          { zernioPostId: "b", platform: "tiktok" as const, publishedAt: "2026-11-24T11:00:00Z" },
        ],
        rows: [
          {
            zernio_post_id: "a",
            platform: "instagram",
            published_at: "2026-11-24T10:00:00Z",
            code_word: "слово",
            views: 1_234_567,
            comments: 89_000,
            completion_rate: 0.5,
            avg_watch_ms: 4000,
            code_word_comments: 12,
            analytics_state: "ready",
            comments_state: "ready",
            fetched_at: NOW.toISOString(),
          },
        ],
      }),
      accounts: [
        { id: "ig-1", platform: "instagram", username: "very_long_account_name_for_phone" },
        { id: "tt-1", platform: "tiktok", username: "another_long_handle" },
      ],
    });
    render(<StatsScreen load={load} />);
    await waitFor(() => expect(screen.getByTestId("stats-views")).toBeInTheDocument());
    const root = screen.getByTestId("stats-screen");
    expect(root.className).toMatch(/min-w-0/);
    expect(root.className).toMatch(/w-full/);
    expect(screen.getByTestId("stats-accounts").className).toMatch(/flex-wrap/);
    expect(screen.getByTestId("stats-accounts").className).not.toMatch(/overflow-x-auto/);
    expect(screen.getByRole("tablist", { name: "Период" }).className).toMatch(/flex-wrap/);
    expect(screen.getByText("very_long_account_name_for_phone", { exact: false })).toBeInTheDocument();
  });

  it("stats copy uses only the short dash and no forbidden words", () => {
    for (const dict of Object.values(CABINET_DICTS)) {
      const text = JSON.stringify(dict.stats) + dict.nav.stats;
      expect(text).not.toMatch(/[\u2013\u2014]/);
      expect(text.toLowerCase()).not.toContain("парти");
    }
  });
});
