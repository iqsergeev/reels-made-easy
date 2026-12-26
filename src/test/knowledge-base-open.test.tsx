import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { AccountAnalysis } from "@/components/cabinet/AccountAnalysis";
import { ANALYSIS_PASSED_KEY } from "@/lib/analysis-passed";
import type { AccountAnalysisView } from "@/lib/account-analysis.server";
import { readFileSync } from "node:fs";

class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= RO;

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(ANALYSIS_PASSED_KEY);
});

const passedView: AccountAnalysisView = {
  ok: true,
  access: "ok",
  keyState: "ok",
  account: { id: "acc1", username: "demo", followers: 100 },
  mismatch: null,
  persistable: true,
  bio: { source: "memory", text: "" },
  analysis: {
    status: "completed",
    brandProfile: "1. Кто автор\nТекст",
    error: null,
    analyzedAt: "2026-12-18T20:40:00Z",
    nextAt: null,
    startedAt: "2026-12-18T20:38:00Z",
    stats: {},
    model: null,
  },
  reels: [],
};

describe("«База знаний о тебе» открывается сразу", () => {
  it("после прохождения разбора заголовок не показывает старое «Разобрать аккаунт», пока грузятся данные", async () => {
    window.localStorage.setItem(ANALYSIS_PASSED_KEY, "1");
    let resolveLoad: (view: AccountAnalysisView) => void = () => undefined;
    const load = vi.fn(
      () =>
        new Promise<AccountAnalysisView>((resolve) => {
          resolveLoad = resolve;
        }),
    );
    render(
      <AccountAnalysis
        load={load}
        connect={async () => ({ ok: false, error: "unavailable" })}
        start={async () => ({ ok: false, error: "busy" })}
        save={async () => ({ ok: true })}
        onOpenKeys={vi.fn()}
        onSubscribe={vi.fn()}
      />,
    );

    expect(screen.getByTestId("analysis-title").textContent).toBe("База знаний о тебе");
    expect(screen.getByTestId("account-analysis").textContent).not.toContain("Разобрать аккаунт");

    resolveLoad(passedView);
    await waitFor(() =>
      expect(screen.getByTestId("analysis-title").textContent).toBe("База знаний о тебе"),
    );
    expect(screen.getByTestId("account-analysis").textContent).not.toContain("Разобрать аккаунт");
  });

  it("кабинет не открывает старую «Распаковку» перед разделом базы знаний", () => {
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cabinet).not.toMatch(/setScreen\("unpack"\)/);
    // С 1.664 базовый /cabinet открывает «Новый чат»; «Разбор аккаунта» открывается по разделу и через go("analysis").
    expect(cabinet).toMatch(/go\("analysis"\)/);
    expect(cabinet).toContain('screen === "analysis"');
  });
});
