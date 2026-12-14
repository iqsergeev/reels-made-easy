import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { AccountAnalysis, fmtElapsed } from "@/components/cabinet/AccountAnalysis";
import type { AccountAnalysisView } from "@/lib/account-analysis.server";
import type { AnalysisReel } from "@/lib/account-analysis";

class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= RO;
afterEach(() => cleanup());

const reels: AnalysisReel[] = Array.from({ length: 12 }, (_, i) => ({
  mediaId: "m" + i, permalink: null, caption: "Рилс " + i, publishedAt: "2026-12-01T00:00:00Z",
  views: 10, reach: 9, saved: 1, likes: 1, comments: 0, shares: 0, avgWatchMs: null,
}));

function view(status: "running" | "failed", o: { error?: string | null; partial?: string | null; startedAt?: string | null }): AccountAnalysisView {
  return {
    ok: true, access: "ok", keyState: "ok",
    account: { id: "acc1", username: "demo", followers: 100 },
    mismatch: null, persistable: true, bio: { source: "memory", text: "" },
    analysis: {
      status, brandProfile: "", error: o.error ?? null, analyzedAt: null, nextAt: null,
      startedAt: o.startedAt ?? null, stats: { run: { partial: o.partial ?? null } }, model: null,
    },
    reels,
  };
}

async function mount(v: AccountAnalysisView) {
  render(<AccountAnalysis load={async () => v} connect={async () => ({ ok: false, error: "unavailable" })} start={async () => ({ ok: false, error: "busy" })} save={async () => ({ ok: true })} onOpenKeys={vi.fn()} onSubscribe={vi.fn()} />);
  await waitFor(() => expect(screen.getByTestId("analysis-status")).toBeTruthy());
}

describe("«Разбор аккаунта»: экран во время разбора и после ошибки", () => {
  it("формат прошедшего времени", () => {
    expect(fmtElapsed(83_000)).toBe("1:23");
    expect(fmtElapsed(3_723_000)).toBe("1:02:03");
  });
  it("во время разбора - таймер «Разбор идёт m:ss» и черновик текста", async () => {
    await mount(view("running", { partial: "1. Кто автор и ниша\nЧерновик", startedAt: new Date(Date.now() - 83_000).toISOString() }));
    const st = screen.getByTestId("analysis-status").textContent ?? "";
    expect(st).toMatch(/Разбор идёт 1:2\d/);
    expect(st).not.toContain("пару минут");
    expect(screen.getByTestId("analysis-partial").textContent).toContain("Черновик");
  });
  it("после таймаута - понятный текст и черновик, без слова error", async () => {
    await mount(view("failed", { error: "timeout", partial: "1. Кто автор\nНачало" }));
    const st = screen.getByTestId("analysis-status").textContent ?? "";
    expect(st).toBe("Разбор не успел завершиться - попробуй ещё раз.");
    expect(screen.getByTestId("analysis-partial").textContent).toContain("Начало");
  });
  it("старый код error показывается по-человечески", async () => {
    await mount(view("failed", { error: "error" }));
    expect(screen.getByTestId("analysis-status").textContent).toBe("Разбор не удался. Попробуй ещё раз чуть позже.");
  });
});
