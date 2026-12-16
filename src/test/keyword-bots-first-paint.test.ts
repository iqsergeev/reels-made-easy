import { afterEach, describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  readKey: vi.fn(async () => "fake-fixture-only"),
  query: vi.fn(),
  written: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => handler,
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/zernio-key.server", () => ({ zernioKeyOf: data.readKey }));
vi.mock("@/lib/social-accounts.server", () => ({
  loadSocialAccounts: vi.fn(async () => ({
    items: [{ platform: "instagram", id: "local_fixture", username: "fake_account" }],
  })),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let userId: unknown;
      let ids: unknown[] | undefined;
      const result = () => ({ data: table === "keyword_bots"
        ? data.rows.filter((row) => row["user_id"] === userId && (!ids || ids.includes(row["id"])))
        : null, error: null });
      const query = {
        eq: (field: string, value: unknown) => {
          data.query(table, field, value);
          if (field === "user_id") userId = value;
          return query;
        },
        in: (_field: string, values: unknown[]) => { ids = values; return query; },
        select: () => query,
        order: () => query,
        limit: () => query,
        neq: () => query,
        gte: () => query,
        maybeSingle: async () => result(),
        update: data.written,
        then: <T>(resolve: (value: ReturnType<typeof result>) => T) => Promise.resolve(result()).then(resolve),
      };
      return query;
    },
  },
}));

import { keywordBotSummaries, listKeywordBots, type ListKeywordBotsResult, type KeywordBotSummaryEntry } from "@/lib/keyword-bots.functions";
import { defaultKeywordBotDraft } from "@/lib/keyword-bots";
import { automationStats, draftToRow } from "@/lib/keyword-bots.server";

const mine = "11111111-1111-4111-8111-111111111111";
const broken = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const draft = draftToRow(defaultKeywordBotDraft("ru", {
  platform: "instagram", id: "local_fixture", username: "fake_account",
}));
const context = { userId: "fake-owner" };
const list = listKeywordBots as unknown as (arg: { context: typeof context }) => Promise<ListKeywordBotsResult>;
const summaries = keywordBotSummaries as unknown as (arg: {
  context: typeof context; data: { ids: string[] };
}) => Promise<KeywordBotSummaryEntry[]>;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("keyword bots list latency boundary", () => {
  it("returns existing and failed own rules without reading the provider key, calling fetch or changing rules", async () => {
    data.rows = [
      { ...draft, id: mine, user_id: context.userId, zernio_automation_ids: ["fixture-mine"] },
      { ...draft, id: broken, user_id: context.userId, is_active: true, sync_error: "unavailable", zernio_automation_ids: [] },
      { ...draft, id: other, user_id: "fake-other", zernio_automation_ids: ["fixture-other"] },
    ];
    const providerFetch = vi.fn(async () => { throw new Error("offline fixture"); });
    vi.stubGlobal("fetch", providerFetch);
    const result = await list({ context });
    expect(result.ok && result.bots.map(({ id, summary }) => ({ id, summary }))).toEqual([
      { id: mine, summary: null }, { id: broken, summary: null },
    ]);
    expect(data.readKey).not.toHaveBeenCalled();
    expect(providerFetch).not.toHaveBeenCalled();
    expect(data.written).not.toHaveBeenCalled();
  });

  it("later summarizes only owned rules, reads no key for other rules and performs only GETs", async () => {
    data.rows = [
      { ...draft, id: mine, user_id: context.userId, zernio_automation_ids: ["fixture-mine"] },
      { ...draft, id: other, user_id: "fake-other", zernio_automation_ids: ["fixture-other"] },
    ];
    const providerFetch = vi.fn(async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify({ automation: { stats: {} } }), { status: 200 }));
    vi.stubGlobal("fetch", providerFetch);
    expect(await summaries({ context, data: { ids: [other] } })).toEqual([]);
    expect(data.readKey).not.toHaveBeenCalled();
    const result = await summaries({ context, data: { ids: [other, mine] } });
    expect(result.map(({ id }) => id)).toEqual([mine]);
    expect(providerFetch).toHaveBeenCalledOnce();
    expect(providerFetch.mock.calls[0]?.[0]).toMatch(/fixture-mine$/);
    expect(providerFetch.mock.calls[0]?.[1]?.method ?? "GET").toBe("GET");
    expect(providerFetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(data.written).not.toHaveBeenCalled();
  });

  it("does not start any remaining provider GET once the shared deadline aborts", async () => {
    const controller = new AbortController();
    const providerFetch = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("offline timeout")), { once: true });
    }));
    vi.stubGlobal("fetch", providerFetch);
    const stats = automationStats("fake-fixture-only", ["fixture-mine", "fixture-extra"], controller.signal);
    controller.abort();
    await expect(stats).resolves.toBeNull();
    expect(providerFetch).toHaveBeenCalledOnce();
  });
});
