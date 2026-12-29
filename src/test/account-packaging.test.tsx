import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AccountAnalysis } from "@/components/cabinet/AccountAnalysis";
import {
  ANALYSIS_SECTIONS,
  buildAnalysisInput,
  memoryBelongsElsewhere,
  mergeAnalysisSections,
  missingAnalysisSections,
  parseBrandProfileSections,
  reelCountNote,
  withLiveHandle,
  type AnalysisReel,
} from "@/lib/account-analysis";
import {
  buildAnalysisExport,
  missingPackagingBlocks,
  normalizePackaging,
  packagingBaseline,
  reelAnomalies,
} from "@/lib/account-packaging";
import { generatePackaging, type PackagingCall } from "@/lib/account-packaging.server";
import {
  loadAnalysisView,
  runAnalysisJob,
  startPackaging,
  type AccountAnalysisView,
  type AnalysisDeps,
} from "@/lib/account-analysis.server";

class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver ??= RO;
afterEach(() => cleanup());

const reels: AnalysisReel[] = Array.from({ length: 21 }, (_, i) => ({
  mediaId: "m" + i,
  permalink: "https://www.instagram.com/reel/R" + i + "/",
  caption: "Подпись " + i,
  publishedAt: new Date(Date.UTC(2026, 11, 28) - i * 86400_000).toISOString(),
  views: 200,
  reach: 150,
  saved: 5,
  likes: 10,
  comments: 1,
  shares: 3,
  avgWatchMs: 8000,
}));
const odd: AnalysisReel = {
  ...reels[0]!,
  mediaId: "odd",
  views: 15,
  reach: 10,
  shares: 95,
  likes: 2,
  saved: 1,
};

const profile = (skip: number[] = []) =>
  ANALYSIS_SECTIONS.map((t, i) => i + 1)
    .filter((i) => !skip.includes(i))
    .map(
      (i) =>
        "## " +
        i +
        ". " +
        ANALYSIS_SECTIONS[i - 1] +
        "\n" +
        (i === 10
          ? [1, 2, 3, 4, 5].map((n) => n + ". Идея ролика номер " + n).join("\n")
          : "- Факт: медиана просмотров около двухсот.\n- Гипотеза: стоит проверить новый формат."),
    )
    .join("\n\n");

const raw = {
  positioning: "Позиционирование",
  segments: [1, 2, 3].map((i) => ({
    name: "Сегмент " + i,
    pain: "Боль",
    want: "Хочет",
    basis: "гипотеза",
  })),
  names: ["Имя 1", "Имя 2", "Имя 3"],
  bios: ["Шапка 1", "Шапка 2", "Шапка 3"],
  offer: "Предложение",
  funnel: [1, 2, 3, 4].map((i) => ({ stage: "Этап " + i, action: "Действие" })),
  rubrics: [1, 2, 3].map((i) => ({
    name: "Рубрика " + i,
    format: "Рилс",
    frequency: "2 в неделю",
    example: "Тема",
  })),
  priorities: [1, 2, 3].map((i) => ({ step: "Шаг " + i, why: "Зачем", when: "Сегодня" })),
  questions: [],
  highlights: [1, 2, 3, 4, 5].map((i) => ({
    title: "Раздел " + i,
    goal: "Цель",
    stories: [1, 2, 3, 4, 5].map((j) => ({ text: "Текст " + j, visual: "Кадр", cta: "Напиши" })),
  })),
  plan: Array.from({ length: 14 }, (_, i) => ({
    day: i + 1,
    format: "Рилс",
    topic: "Тема " + (i + 1),
    goal: "Охват",
  })),
  tests: [1, 2].map((i) => ({
    hypothesis: "Проверка " + i,
    variantA: "А",
    variantB: "Б",
    metric: "Просмотры",
    baseline: "200",
  })),
};
const pack: PackagingCall = async () => raw;

function fakeDb(initial: Record<string, unknown> | null) {
  const state = { row: initial };
  const reelRows = reels.map((r) => ({
    media_id: r.mediaId,
    permalink: r.permalink,
    caption: r.caption,
    published_at: r.publishedAt,
    views: r.views,
    reach: r.reach,
    saved: r.saved,
    likes: r.likes,
    comments: r.comments,
    shares: r.shares,
    avg_watch_ms: r.avgWatchMs,
  }));
  const db = {
    from: (table: string) => {
      const rows = () =>
        table === "account_analyses"
          ? state.row
            ? [state.row]
            : []
          : table === "account_reels"
            ? reelRows
            : [];
      const c: Record<string, unknown> = {};
      Object.assign(c, {
        select: () => c,
        eq: () => c,
        order: () => c,
        in: () => c,
        limit: () => Promise.resolve({ data: rows(), error: null }),
        maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
        then: (r: (v: unknown) => void) => r({ data: rows(), error: null }),
        update: (p: Record<string, unknown>) => {
          if (table === "account_analyses") state.row = { ...(state.row ?? {}), ...p };
          const u: Record<string, unknown> = {};
          Object.assign(u, { eq: () => u, then: (r: (v: unknown) => void) => r({ error: null }) });
          return u;
        },
        upsert: () => Promise.resolve({ error: null }),
      });
      return c;
    },
  } as unknown as AnalysisDeps["admin"];
  return { db, state };
}

function deps(admin: AnalysisDeps["admin"], over: Partial<AnalysisDeps> = {}): AnalysisDeps {
  return {
    admin,
    access: async () => "ok",
    isAdmin: async () => false,
    ownKey: async () => "k",
    workspace: async () => ({
      profileId: "p",
      accounts: [{ id: "acc1", username: "demo", followers: 100 }],
    }),
    connectUrl: async () => "https://example.com",
    fetchData: async () => ({ state: "ok", reels, followers: 100, audience: null, growth: [] }),
    bioSources: async () => ({ memory: null, onboarding: null }),
    callModel: async () => ({ text: profile(), model: "gpt-6.3-astra" }),
    packaging: pack,
    now: () => new Date(),
    ...over,
  };
}

const row = (over: Record<string, unknown> = {}) => ({
  account_key: "instagram:acc1",
  username: "demo",
  bio: null,
  status: "completed",
  brand_profile: profile(),
  error: null,
  model: null,
  started_at: null,
  analyzed_at: new Date().toISOString(),
  updated_at: null,
  stats: { reels: 21, followers: 100 },
  ...over,
});

describe("Разбор аккаунта: полнота, актуальный аккаунт и упаковка", () => {
  it("нумерованные идеи внутри блока 10 не ломают разделы", () => {
    const sections = parseBrandProfileSections(profile());
    expect(sections.map((s) => s.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(sections[9]!.body).toContain("5. Идея ролика номер 5");
    expect(missingAnalysisSections(profile([4, 10]))).toEqual([4, 10]);
    const merged = mergeAnalysisSections(
      profile([4]),
      "## 4. Формулы хуков\n- Гипотеза: вопрос в начале",
    );
    expect(missingAnalysisSections(merged)).toEqual([]);
  });

  it("объясняет расхождение числа роликов и помечает аномалии", () => {
    expect(reelCountNote(21, 18)).toContain("21");
    expect(reelCountNote(18, 18)).toBeNull();
    expect(reelAnomalies(odd)).toMatchObject([{ metric: "shares", baseName: "views" }]);
    expect(reelAnomalies(reels[0]!)).toEqual([]);
    const { input } = buildAnalysisInput({
      username: "demo",
      followers: 100,
      reels: [odd, ...reels.slice(1)],
    });
    expect(input).toContain("18 последних из 21");
    expect(input).toContain("репосты аномалия");
    expect(packagingBaseline([odd]).some((b) => b.includes("репостов"))).toBe(false);
  });

  it("привязывает текст к актуальному аккаунту", () => {
    const old = "Ты ведёшь @avrora.broker (https://www.instagram.com/avrora.broker/)";
    expect(withLiveHandle(old, "avrora.content")).toBe(
      "Ты ведёшь @avrora.content (https://www.instagram.com/avrora.content/)",
    );
    expect(memoryBelongsElsewhere(old, "demo")).toBe(true);
    expect(memoryBelongsElsewhere(old, "avrora.broker")).toBe(false);
    expect(memoryBelongsElsewhere("Пишу про отношения", "demo")).toBe(false);
  });

  it("переживает разовый сбой сервиса статистики", async () => {
    const { db } = fakeDb(row());
    let n = 0;
    const view = await loadAnalysisView(
      db,
      "u1",
      deps(db, {
        workspace: async () => {
          if (n++ === 0) throw new Error("flaky");
          return { profileId: "p", accounts: [{ id: "acc1", username: "demo" }] };
        },
      }),
    );
    expect(view.ok && view.keyState).toBe("ok");
    expect(view.ok && view.account?.id).toBe("acc1");
  });

  it("дозаполняет пропущенный блок и сохраняет упаковку", async () => {
    const { db, state } = fakeDb(row({ status: "queued" }));
    let calls = 0;
    let fetches = 0;
    const status = await runAnalysisJob(
      "u1",
      { id: "acc1", username: "demo" },
      "k",
      deps(db, {
        fetchData: async () =>
          fetches++ === 0
            ? { state: "unavailable" }
            : { state: "ok", reels, followers: 100, audience: null, growth: [] },
        callModel: async () => ({
          text: calls++ === 0 ? profile([10]) : "## 10. 5 идей рилсов на неделю\n- Идея",
          model: "gpt-6.3-astra",
        }),
      }),
      null,
      "Продажи",
    );
    expect(status).toBe("completed");
    const stats = state.row!["stats"] as {
      analyzedReels: number;
      missingSections: number[];
      packaging: { status: string; report: { goal: string } };
    };
    expect(stats.analyzedReels).toBe(18);
    expect(stats.missingSections).toEqual([]);
    expect(stats.packaging.status).toBe("ready");
    expect(stats.packaging.report.goal).toBe("Продажи");
  });

  it("собирает упаковку по готовому разбору и держит паузу", async () => {
    const { db, state } = fakeDb(row());
    const d = deps(db);
    expect(
      await startPackaging("u1", d, { accountId: "acc1", goal: "Подложки и суфлёр", wait: true }),
    ).toEqual({ ok: true });
    const p = (
      state.row!["stats"] as {
        packaging: { status: string; report: ReturnType<typeof normalizePackaging> };
      }
    ).packaging;
    expect(p.status).toBe("ready");
    expect(missingPackagingBlocks(p.report)).toEqual([]);
    expect(await startPackaging("u1", d, { accountId: "acc1", goal: "x", wait: true })).toEqual({
      ok: false,
      error: "cooldown",
    });
    expect(
      await startPackaging("u1", deps(db, { access: async () => "subscription" }), {
        accountId: "acc1",
      }),
    ).toEqual({ ok: false, error: "subscription" });
  });

  it("не задваивает нумерацию в воронке и приоритетах", () => {
    const p = normalizePackaging(
      {
        ...raw,
        funnel: [{ stage: "1. Просмотр ролика", action: "Действие" }],
        priorities: [{ step: "2) Обнови шапку", why: "", when: "" }],
      },
      "",
    );
    expect(p.funnel[0]!.stage).toBe("Просмотр ролика");
    expect(p.priorities[0]!.step).toBe("Обнови шапку");
  });

  it("перезапрашивает неполную часть упаковки", async () => {
    const seen: string[] = [];
    const report = await generatePackaging(
      async ({ part }) => {
        seen.push(part);
        return part === "plan" && seen.filter((s) => s === "plan").length === 1
          ? { plan: [], tests: [] }
          : raw;
      },
      { userId: "u1", input: "", goal: "", baseline: [] },
    );
    expect(seen.filter((s) => s === "plan")).toHaveLength(2);
    expect(report.plan).toHaveLength(14);
  });

  it("экспорт включает факты, проверку метрик и упаковку", () => {
    const text = buildAnalysisExport({
      username: "demo",
      analyzedAt: "2026-12-29T10:00:00Z",
      brandProfile: profile(),
      countNote: reelCountNote(21, 18),
      anomalies: reelAnomalies(odd),
      baseline: packagingBaseline(reels),
      packaging: normalizePackaging(raw, "Цель"),
    });
    for (const s of [
      "@demo",
      "Факты: база сравнения",
      "Проверка метрик",
      "Упаковка аккаунта",
      "План на 14 дней",
      "Проверки гипотез",
    ])
      expect(text).toContain(s);
  });

  it("показывает упаковку, пояснение и кнопку экспорта", async () => {
    const view: AccountAnalysisView = {
      ok: true,
      access: "ok",
      keyState: "ok",
      account: { id: "acc1", username: "demo", followers: 100 },
      mismatch: null,
      connectedAccounts: [{ id: "acc1", username: "demo", primary: true }],
      persistable: true,
      bio: { source: "memory", text: "" },
      analysis: {
        status: "completed",
        brandProfile: profile(),
        error: null,
        analyzedAt: new Date().toISOString(),
        nextAt: null,
        model: null,
        startedAt: null,
        stats: {
          reels: 21,
          packaging: {
            status: "ready",
            startedAt: new Date().toISOString(),
            goal: "Цель",
            report: normalizePackaging(raw, "Цель"),
          },
        },
      },
      reels: [odd, ...reels.slice(1)],
    };
    const onPack = vi.fn(async () => ({ ok: true as const }));
    render(
      <AccountAnalysis
        load={async () => view}
        connect={vi.fn()}
        start={vi.fn()}
        save={vi.fn()}
        pack={onPack}
        onOpenKeys={vi.fn()}
        onSubscribe={vi.fn()}
      />,
    );
    await screen.findByTestId("packaging-report");
    expect(screen.getAllByTestId("analysis-profile-card")).toHaveLength(11);
    expect(screen.getByTestId("analysis-count-note")).toHaveTextContent("18");
    expect(screen.getByTestId("analysis-anomalies")).toBeInTheDocument();
    expect(screen.getByTestId("analysis-export")).toBeInTheDocument();
    expect(screen.getAllByTestId("packaging-highlight")).toHaveLength(5);
    fireEvent.change(screen.getByTestId("packaging-goal"), { target: { value: "Новая цель" } });
    fireEvent.click(screen.getByTestId("packaging-build"));
    await waitFor(() => expect(onPack).toHaveBeenCalledWith("acc1", "Новая цель"));
  });
});
