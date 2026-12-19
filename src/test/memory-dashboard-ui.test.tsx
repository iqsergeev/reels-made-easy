import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AccountAnalysis } from "@/components/cabinet/AccountAnalysis";
import {
  extractDashboardMetrics,
  parseBrandProfileSections,
  pickKeyInsight,
  topReelsByViews,
  type AnalysisReel,
} from "@/lib/account-analysis";
import type { AccountAnalysisView } from "@/lib/account-analysis.server";

class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= RO;
afterEach(() => cleanup());

const sampleReels: AnalysisReel[] = [
  { mediaId: "r1", permalink: "https://www.instagram.com/reel/1/", caption: "Мем в машине + склейка", publishedAt: "2026-12-10T00:00:00Z", views: 404000, reach: 380000, saved: 2100, likes: 12000, comments: 140, shares: 900, avgWatchMs: null },
  { mediaId: "r2", permalink: "https://www.instagram.com/reel/2/", caption: "Ночная улица + текст", publishedAt: "2026-12-12T00:00:00Z", views: 210000, reach: 190000, saved: 950, likes: 6200, comments: 80, shares: 400, avgWatchMs: null },
  { mediaId: "r3", permalink: "https://www.instagram.com/reel/3/", caption: "Монолог-размышление", publishedAt: "2026-12-14T00:00:00Z", views: 190, reach: 170, saved: 2, likes: 15, comments: 1, shares: 0, avgWatchMs: null },
];

const sampleProfile = [
  "1. Кто автор и ниша",
  "Автор лёгких рилс о жизни, людях и отношениях.",
  "",
  "2. Аудитория",
  "Мужчины и женщины 25-44 лет, устали от рутины.",
  "",
  "3. Форматы, что заходит и почему (с цифрами)",
  "Мем в машине набрал 404 тыс. просмотров (https://www.instagram.com/reel/1/).",
  "",
  "11. Короткий блок «База знаний о тебе для ассистента»",
  "Делай ставку на короткие мемы с резкой склейкой 3 раза в неделю.",
].join("\n");

describe("Дашборд «База знаний о тебе»: парсинг и реальные метрики", () => {
  it("разбирает нумерованные разделы профиля на структурированные блоки и находит главный инсайт", () => {
    const sections = parseBrandProfileSections(sampleProfile);
    expect(sections).toHaveLength(4);
    expect(sections[0]?.title).toBe("Кто автор и ниша");
    expect(sections[3]?.index).toBe(11);
    expect(pickKeyInsight(sections)).toContain("Делай ставку на короткие мемы");
  });

  it("не возвращает выдуманные метрики, если данных нет", () => {
    expect(extractDashboardMetrics({}, [], null)).toEqual([]);
    const metrics = extractDashboardMetrics({ views: 614190, medianViews: 210000, saved: 3052, followers: 12400 }, sampleReels, 12400);
    expect(metrics.map((m) => m.key)).toEqual(["views", "median", "saved", "followers"]);
  });

  it("сортирует топ рилсов по просмотрам по убыванию", () => {
    expect(topReelsByViews(sampleReels, 2).map((r) => r.mediaId)).toEqual(["r1", "r2"]);
  });

  it("рендерит монохромный дашборд: шапка, главный инсайт, KPI, блоки профиля, топ рилсов и редактирование", async () => {
    const view: AccountAnalysisView = {
      ok: true,
      access: "ok",
      keyState: "ok",
      account: { id: "acc1", username: "alex.sergeev_live", followers: 12400 },
      mismatch: null,
      persistable: true,
      bio: { source: "memory", text: "" },
      analysis: {
        status: "completed",
        brandProfile: sampleProfile,
        error: null,
        analyzedAt: "2026-12-18T20:40:00Z",
        nextAt: null,
        startedAt: "2026-12-18T20:38:00Z",
        stats: { reels: 3, views: 614190, medianViews: 210000, saved: 3052, followers: 12400 },
        model: null,
      },
      reels: sampleReels,
    };

    const save = vi.fn(async () => ({ ok: true as const }));
    render(
      <AccountAnalysis
        load={async () => view}
        connect={async () => ({ ok: false, error: "unavailable" })}
        start={async () => ({ ok: false, error: "busy" })}
        save={save}
        onOpenKeys={vi.fn()}
        onSubscribe={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByTestId("analysis-hero")).toBeTruthy());
    expect(screen.getByTestId("analysis-key-insight").textContent).toContain("Делай ставку на короткие мемы");
    expect(screen.getByTestId("analysis-kpis").textContent).toContain("614");
    expect(screen.getAllByTestId("analysis-profile-card")).toHaveLength(4);
    expect(screen.getByTestId("analysis-top-reels").textContent).toContain("Мем в машине + склейка");
    expect(screen.getByTestId("account-analysis").textContent).not.toContain("—");

    fireEvent.click(screen.getByTestId("analysis-edit"));
    expect(screen.getByTestId("analysis-profile-input")).toBeTruthy();
  });
});
