import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadProductionTextContext } from "@/lib/production-text-context.server";
import { productionTextAccountId } from "@/lib/production-text-source";
import { productionTextBriefInput } from "@/lib/production-text-brief";
import { EMPTY_BRIEF } from "@/lib/cabinet-content";

const unpack = vi.hoisted(() => ({ loadUnpackProfile: vi.fn(), loadRecentHooks: vi.fn() }));
vi.mock("@/lib/unpack.server", () => ({
  ...unpack,
  hooksForPrompt: (items: string[]) => items,
}));

const now = new Date("2026-03-31T12:00:00Z");
const base = { lang: "ru" as const };
const link = (id: string, extra?: Record<string, unknown>) => ({
  user_id: "owner", platform: "instagram", zernio_account_id: id, username: id,
  ...extra,
});
const analysis = (id: string, value: string, extra?: Record<string, unknown>) => ({
  user_id: "owner", account_key: `instagram:${id}`, status: "completed",
  analyzed_at: "2026-03-30T12:00:00Z", brand_profile: value,
  ...extra,
});
const fakeDb = (...results: unknown[]) => {
  const mock = {
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn(),
  };
  results.forEach((value) => mock.maybeSingle.mockResolvedValueOnce({ data: value }));
  return { mock, db: mock as unknown as SupabaseClient };
};

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Production text source: verified owner and selected Instagram", () => {
  it("keeps a manually entered topic separate from saved memory", async () => {
    const context = await loadProductionTextContext(
      undefined,
      "owner",
      { ...base, accountId: null, manualScenario: true, product: "Кофе", audience: "Бариста" },
      "hook",
      { history: true },
    );
    expect(context.unpack).toBeNull();
    expect(context.promptContext).toBe("");
    expect(unpack.loadUnpackProfile).not.toHaveBeenCalled();
    expect(unpack.loadRecentHooks).not.toHaveBeenCalled();
  });

  it.each(["hook", "script"] as const)("uses only fresh owned analysis for %s and isolates a switch from A to B", async (format) => {
    vi.useFakeTimers({ now });
    const a = fakeDb(link("a"), analysis("a", "1. Направление: Домашний кофе\n2. Аудитория: Начинающие\n3. Метрики\nПриватные метрики"));
    const b = fakeDb(link("b"), analysis("b", "1. Направление: Дача\n2. Аудитория: Садоводы"));
    const selected = await loadProductionTextContext(a.db, "owner", { ...base, accountId: "a" }, format, { history: true, handle: true });
    const next = await loadProductionTextContext(b.db, "owner", { ...base, accountId: "b" }, format, { history: true, handle: true });
    expect(a.mock.eq.mock.calls).toEqual([
      ["user_id", "owner"], ["platform", "instagram"], ["zernio_account_id", "a"],
      ["user_id", "owner"], ["account_key", "instagram:a"], ["status", "completed"],
    ]);
    expect(a.mock.from.mock.calls).toEqual([["social_accounts"], ["account_analyses"]]);
    expect(selected).toMatchObject({ unpack: null, recent: [], history: [], handle: "a", needsBrief: false });
    expect(JSON.parse(selected.promptContext)).toMatchObject({ format, facts: { topic: "Домашний кофе", audience: "Начинающие" } });
    expect(selected.promptContext).not.toMatch(/Приватные|owner|Дача/);
    expect(next.promptContext).toContain("Дача");
    expect(next.promptContext).not.toContain("Домашний кофе");
    expect(unpack.loadUnpackProfile).toHaveBeenCalledWith("owner");
    expect(unpack.loadRecentHooks).not.toHaveBeenCalled();
  });

  it("rejects foreign, wrong-platform and no-longer-linked accounts before reading the analysis", async () => {
    for (const connection of [link("a", { user_id: "other" }), link("a", { platform: "tiktok" }), link("b"), null]) {
      const { mock, db } = fakeDb(connection, null);
      const result = await loadProductionTextContext(db, "owner", {
        ...base, accountId: "a", product: "Явная тема, но аккаунт чужой",
      }, "hook");
      expect(result).toMatchObject({ accountUnavailable: true, needsBrief: false, unpack: null, promptContext: "", handle: "" });
      expect(mock.from).not.toHaveBeenCalledWith("account_analyses");
    }
  });

  it.each([
    { user_id: "foreign" }, { account_key: "instagram:b" }, { status: "queued" },
    { analyzed_at: "2026-02-28T12:00:00Z" }, { analyzed_at: "2026-03-31T12:00:01Z" }, { analyzed_at: "bad" },
  ])("ignores invalid/old/future/scope-mismatched reports %j", async (patch) => {
    vi.useFakeTimers({ now });
    const { db } = fakeDb(link("a"), analysis("a", "1. Направление: Аксессуары", patch));
    const result = await loadProductionTextContext(db, "owner", { ...base, accountId: "a" }, "script");
    expect(result).toMatchObject({ needsBrief: true, promptContext: "", unpack: null });
    expect(unpack.loadUnpackProfile).toHaveBeenCalledWith("owner");
  });

  it("retains explicit product/audience when only the brief is available; never asks another account", async () => {
    const { mock, db } = fakeDb(link("a"), null);
    const data = productionTextBriefInput(
      { ...EMPTY_BRIEF, niche: "realty", nicheSubtype: "realtor", product: "Старая тема", about: "Глобальное био", notes: ["Чужой скриншот"] },
      "ru", "a", { topic: "Садовые инструменты", audience: "Дачники" },
    );
    expect(data).toMatchObject({ accountId: "a", product: "Садовые инструменты", audience: "Дачники", about: "", niche: null, nicheSubtype: "", notes: [] });
    const withNotes = { ...EMPTY_BRIEF, notes: ["Наблюдения из давнего скриншота"] };
    expect(productionTextBriefInput(withNotes, "ru", null).notes).toEqual([]);
    expect(productionTextBriefInput(withNotes, "ru").notes).toEqual(withNotes.notes);
    expect(await loadProductionTextContext(db, "owner", data, "script")).toMatchObject({ needsBrief: false, promptContext: "", unpack: null });
    expect(mock.from.mock.calls).toEqual([["social_accounts"], ["account_analyses"]]);
  });

  it("explicit null uses own confirmed brief without hidden account, legacy omission remains compatible", async () => {
    const own = { direction: "Ручной бриф" };
    unpack.loadUnpackProfile.mockResolvedValue(own);
    unpack.loadRecentHooks.mockResolvedValue(["Прежний хук"]);
    const { mock, db } = fakeDb({ instagram_username: "legacy" });
    const none = await loadProductionTextContext(db, "owner", { ...base, accountId: null }, "script", { history: true, handle: true });
    expect(none).toMatchObject({ unpack: own, handle: "", history: [], promptContext: "", needsBrief: false });
    expect(mock.from).not.toHaveBeenCalled();
    expect(unpack.loadRecentHooks).not.toHaveBeenCalled();
    const legacy = await loadProductionTextContext(db, "owner", base, "script", { history: true, handle: true });
    expect(legacy).toMatchObject({ unpack: own, handle: "legacy", history: ["Прежний хук"] });
    expect(unpack.loadUnpackProfile).toHaveBeenCalledWith("owner");
    unpack.loadUnpackProfile.mockResolvedValueOnce(null);
    expect(await loadProductionTextContext(db, "owner", { ...base, accountId: null }, "hook")).toMatchObject({ unpack: null, needsBrief: false });
  });

  it("does not accept an Instagram URL, handle, or owner from the browser input", () => {
    for (const value of ["https://example.test/ig", "@a", "", "instagram:a", { userId: "x", accountId: "a" }])
      expect(productionTextAccountId.safeParse(value).success).toBe(false);
    expect(productionTextAccountId.parse("a_B-2")).toBe("a_B-2");
    expect(productionTextAccountId.parse(null)).toBeNull();
    expect(productionTextAccountId.parse(undefined)).toBeUndefined();
  });
});
