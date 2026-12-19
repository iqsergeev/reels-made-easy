import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const mock = vi.hoisted(() => ({
  hook: vi.fn(),
  story: vi.fn(),
  stories: vi.fn(),
  sample: vi.fn(),
  loadProfile: vi.fn(),
  recent: vi.fn(),
  confirmedProfile: vi.fn(),
  from: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    type Call = { data: unknown; context: unknown };
    let validate = (data: unknown) => data;
    const chain = {
      middleware: () => chain,
      inputValidator: (fn: typeof validate) => { validate = fn; return chain; },
      handler: (fn: (call: Call) => unknown) => (call: Call) => fn({ ...call, data: validate(call.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mock.from } }));
vi.mock("@/lib/reel-batches.functions", () => ({ isMissingRpc: () => false }));
vi.mock("@/lib/unpack.server", () => ({
  loadUnpackProfile: mock.loadProfile, loadRecentHooks: mock.recent,
  requireUnpack: vi.fn(async () => null), requireCabinet: vi.fn(async () => null),
  hooksForPrompt: (items: string[]) => items,
}));
vi.mock("@/lib/author-unpack.server", () => ({ loadConfirmedAuthorProfile: mock.confirmedProfile }));
vi.mock("@/lib/niche-hooks.server", () => ({ generateBriefHooks: mock.hook }));
vi.mock("@/lib/scenario-reels.server", () => ({ generateScenarioItem: mock.story, generateScenarioItems: mock.stories }));
vi.mock("@/lib/scenario-samples.server", () => ({ generateSampleScenarios: mock.sample }));

import { generateHookPreview, hookPreviewFor, hookPreviewInput } from "@/lib/hook-preview.functions";
import { generateScenarioPreview } from "@/lib/scenario-reels.functions";
import { makeScenarioDrafts, regenerateScenarioDraft } from "@/lib/scenario-samples.functions";

const base = { niche: null, lang: "ru", codeWord: "", count: 2 } as const;
const draftId = "11111111-1111-4111-8111-111111111111";
const asset = { path: "owner/a.mp4", name: "a.mp4", size: 20, contentType: "video/mp4" };
const stories = [{ paragraphs: ["Представь: ситуация.", "Второй момент.", "Последний шаг."], caption: "Пример: подпись" }];

const fixtures = ({ owned = true, report = true, topic = "Домашний кофе", stale = false }:
  { owned?: boolean; report?: boolean; topic?: string; stale?: boolean } = {}) => {
  const calls = [] as { table: string; filters: Record<string, unknown> }[];
  const writes = [] as unknown[];
  const row = {
    id: draftId, object_path: "owner/a.mp4", file_name: "a.mp4", file_size: 20, content_type: "video/mp4",
    reel_style: "scenario", status: "draft", hook_text: "текст другой темы", caption: "",
    created_at: "2026-03-20T12:00:00Z",
  };
  mock.from.mockImplementation((table: string) => {
    const filters = {} as Record<string, unknown>;
    calls.push({ table, filters });
    const q = {
      select: () => q,
      eq: (key: string, value: unknown) => { filters[key] = value; return q; },
      neq: () => q,
      is: () => q,
      order: () => q,
      limit: () => q,
      insert: async (items: unknown) => { writes.push(items); return { error: null }; },
      update: (data: unknown) => { writes.push(data); return q; },
      maybeSingle: async () => {
        if (table === "social_accounts")
          return { data: { user_id: owned ? "owner" : "another-user", platform: "instagram", zernio_account_id: filters["zernio_account_id"], username: "verified" } };
        if (table === "account_analyses")
          return { data: report ? {
            user_id: "owner", account_key: filters["account_key"], analyzed_at: new Date(Date.now() - (stale ? 40 * 86_400_000 : 300_000)).toISOString(),
            status: "completed", brand_profile: `1. Направление: ${topic}\n2. Аудитория: Начинающие`,
          } : null };
        if (table === "workshop_drafts") return { data: row };
        throw new Error("Unplanned table: " + table);
      },
      then: (resolve: (v: unknown) => unknown) => resolve({ count: 0, data: [row], error: null }),
    };
    return q;
  });
  const db = { from: mock.from } as unknown as SupabaseClient;
  return { calls, writes, db };
};
const call = (fn: unknown, data: unknown, db: SupabaseClient) => (
  fn as (args: { data: unknown; context: { userId: string; supabase: SupabaseClient } }) => Promise<unknown>
)({ data, context: { userId: "owner", supabase: db } });

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("Production handlers: exact account paths with local providers only", () => {
  it("reads exact fresh selected account and asks for mechanism IDs once, never putting arbitrary source prose in a hook", async () => {
    const { db, calls } = fixtures({ topic: "Домашняя керамика" });
    mock.hook.mockResolvedValue(["tradeoff", "tradeoff", "выдумано: 10 000 просмотров", "first-step", "myth"]);
    const result = await call(generateHookPreview, {
      ...base, count: 7, accountId: "chosen", workshopPatterns: true, product: "тема другого аккаунта",
    }, db);
    expect(result).toMatchObject({ hooks: [], source: "templates", workshopHookBank: {
      topic: "ceramics", angles: ["tradeoff", "first-step", "myth"],
    } });
    expect(mock.hook).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      product: "", audience: "", unpack: null, promptContext: expect.stringContaining("Домашняя керамика"),
    }), 7, { workshopPatternsOnly: true, maxRetries: 0 });
    expect(calls[1]).toMatchObject({ table: "account_analyses", filters: {
      user_id: "owner", account_key: "instagram:chosen", status: "completed",
    } });
    expect(mock.loadProfile).toHaveBeenCalledWith("owner");
  });

  it("doesn't call the model for stale or unauthorized Workshop pattern requests", async () => {
    const baseRequest = { ...base, count: 7, accountId: "chosen", workshopPatterns: true };
    expect(await call(generateHookPreview, baseRequest, fixtures({ stale: true }).db)).toEqual({
      hooks: [], source: "templates", codeWord: "",
    });
    expect(await call(generateHookPreview, baseRequest, fixtures({ owned: false }).db))
      .toMatchObject({ hooks: [], error: expect.stringMatching(/недоступен/) });
    expect(mock.hook).not.toHaveBeenCalled();
  });

  it("uses safe topic of the exact selected report when the hook provider returns 402 once", async () => {
    const { db, calls } = fixtures();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mock.hook.mockRejectedValueOnce(new Error("test 402"));
    const result = await call(generateHookPreview, { ...base, accountId: "chosen" }, db);
    expect(result).toMatchObject({ source: "templates" });
    expect(JSON.stringify(result)).toContain("Домашний кофе");
    expect(mock.hook).toHaveBeenCalledTimes(1);
    expect(mock.hook.mock.calls[0]?.[0]).toMatchObject({ unpack: null, avoid: [] });
    expect(mock.hook.mock.calls[0]?.[0]).not.toHaveProperty("accountId");
    expect(calls[1]).toMatchObject({ table: "account_analyses", filters: { user_id: "owner", account_key: "instagram:chosen", status: "completed" } });
    expect(mock.loadProfile).toHaveBeenCalledWith("owner");
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("keeps explicit theme when linked but no report, and refuses an empty brief without another provider call", async () => {
    const { db } = fixtures({ report: false });
    expect(await call(generateHookPreview, { ...base, accountId: "chosen" }, db)).toMatchObject({ error: expect.stringMatching(/Свежего разбора/) });
    mock.hook.mockResolvedValueOnce(["Явная тема: проверить грунт", "Выбери инструмент для дачи"]);
    expect(await call(generateHookPreview, { ...base, accountId: "chosen", product: "Грунт", audience: "Дачники" }, db)).toMatchObject({ source: "ai" });
    expect(mock.hook).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      product: "Грунт", audience: "Дачники", unpack: null, promptContext: "",
    }), 2);
    expect(mock.loadProfile).toHaveBeenCalledWith("owner");
  });

  it("does not call the hook or scenarios for an unowned selection, even with an explicit topic", async () => {
    const { db, writes } = fixtures({ owned: false });
    const source = { ...base, accountId: "foreign", product: "Явная тема" };
    expect(await hookPreviewFor("owner", hookPreviewInput.parse(source), db)).toMatchObject({ error: expect.stringMatching(/недоступен/) });
    expect(await call(generateScenarioPreview, source, db)).toMatchObject({ ok: false, error: expect.stringMatching(/недоступен/) });
    expect(await call(makeScenarioDrafts, { items: [asset], brief: source, buildRequested: true }, db)).toMatchObject({ ok: false, error: expect.stringMatching(/недоступен/) });
    expect(mock.hook).not.toHaveBeenCalled();
    expect(mock.stories).not.toHaveBeenCalled();
    expect(mock.sample).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
  });

  it("uses the same scoped brief in scenario preview, Workshop draft creation and regeneration", async () => {
    const { db, writes } = fixtures();
    mock.stories.mockResolvedValueOnce([{ hook: "Представь: проверка", caption: "Пример: первая подпись" }]);
    mock.sample.mockResolvedValue(stories);
    const source = { ...base, accountId: "chosen", product: "Идея пользователя" };
    expect(await call(generateScenarioPreview, source, db)).toMatchObject({ ok: true, handle: "verified" });
    expect(await call(makeScenarioDrafts, { items: [asset], brief: source }, db)).toMatchObject({ ok: true });
    expect(await call(regenerateScenarioDraft, { id: draftId, brief: source }, db)).toMatchObject({ ok: true });
    const calls = [mock.stories.mock.calls[0], ...mock.sample.mock.calls];
    expect(calls).toHaveLength(3);
    for (const args of calls) {
      expect(args).toBeDefined();
      const brief = args?.[0];
      expect(brief).toMatchObject({ product: "Идея пользователя", handle: "verified", unpack: null, productionExample: true });
      expect(brief.promptContext).toContain("Домашний кофе");
      expect(brief.avoid ?? []).not.toContain("текст другой темы");
    }
    expect(writes).toHaveLength(2);
    expect(mock.confirmedProfile).not.toHaveBeenCalled();
    expect(mock.loadProfile).toHaveBeenCalledWith("owner");
  });
});
