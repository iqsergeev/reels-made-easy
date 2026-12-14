import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AccountAnalysis, REELS_PAGE } from "@/components/cabinet/AccountAnalysis";
import type { AccountAnalysisView } from "@/lib/account-analysis.server";
import type { AnalysisReel } from "@/lib/account-analysis";

class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= RO;

afterEach(() => cleanup());

const reels = (n: number): AnalysisReel[] =>
  Array.from({ length: n }, (_, i) => ({
    mediaId: "m" + i,
    permalink: "https://example.com/reel/" + i,
    caption: "Рилс номер " + (i + 1),
    publishedAt: new Date(Date.UTC(2026, 11, 1) - i * 86400_000).toISOString(),
    views: 1000 + i, reach: 800 + i, saved: 10 + i, likes: 5, comments: 1, shares: 1, avgWatchMs: null,
  }));

const view = (n: number): AccountAnalysisView => ({
  ok: true,
  access: "ok",
  keyState: "ok",
  account: { id: "acc1", username: "test.account", followers: 5000 },
  mismatch: null,
  persistable: true,
  bio: { source: "memory", text: "" },
  analysis: {
    status: "completed",
    brandProfile: "1. Кто автор и ниша\nТекст профиля.",
    error: null,
    analyzedAt: "2026-12-14T20:00:00Z",
    nextAt: "2026-12-15T20:00:00Z",
    startedAt: "2026-12-14T19:55:00Z",
    stats: { reels: n, followers: 5000 },
    model: null,
  },
  reels: reels(n),
});

async function mount(n: number) {
  const noop = vi.fn();
  render(
    <AccountAnalysis
      load={async () => view(n)}
      connect={async () => ({ ok: false, error: "unavailable" })}
      start={async () => ({ ok: false, error: "busy" })}
      save={async () => ({ ok: true })}
      onOpenKeys={noop}
      onSubscribe={noop}
    />,
  );
  await waitFor(() => expect(screen.getByTestId("analysis-reels")).toBeTruthy());
}

const items = () => screen.getByTestId("analysis-reels").querySelectorAll("li").length;

describe("«Разбор аккаунта»: список рилсов по 10", () => {
  it("сначала 10 рилсов, «Ещё 10» добавляет по 10 и пропадает, когда показаны все", async () => {
    expect(REELS_PAGE).toBe(10);
    await mount(25);
    expect(items()).toBe(10);
    expect(screen.getByTestId("analysis-reels-count").textContent).toBe("Показано 10 из 25");
    fireEvent.click(screen.getByTestId("analysis-reels-more"));
    expect(items()).toBe(20);
    expect(screen.getByTestId("analysis-reels-count").textContent).toBe("Показано 20 из 25");
    expect(screen.getByText("Рилс номер 20")).toBeTruthy();
    fireEvent.click(screen.getByTestId("analysis-reels-more"));
    expect(items()).toBe(25);
    expect(screen.getByTestId("analysis-reels-count").textContent).toBe("Показано 25 из 25");
    expect(screen.queryByTestId("analysis-reels-more")).toBeNull();
  });

  it("статистика каждого рилса на месте", async () => {
    await mount(25);
    const first = screen.getByTestId("analysis-reels").querySelector("li")!;
    expect(first.textContent).toMatch(/1\s000 просмотров/);
    expect(first.textContent).toContain("охват 800");
    expect(first.textContent).toContain("сохранений 10");
    expect(screen.getByTestId("analysis-chart-views")).toBeTruthy();
  });

  it("если рилсов 10 или меньше, кнопки и счётчика нет", async () => {
    await mount(10);
    expect(items()).toBe(10);
    expect(screen.queryByTestId("analysis-reels-more")).toBeNull();
    expect(screen.queryByTestId("analysis-reels-count")).toBeNull();
  });

  it("тексты кнопки и счётчика без длинного тире", async () => {
    await mount(25);
    expect(screen.getByTestId("analysis-reels-more-row").textContent).not.toMatch(/[\u2014\u2013]/);
  });
});
