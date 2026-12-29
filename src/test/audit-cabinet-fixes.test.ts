import { afterEach, describe, expect, it, vi } from "vitest";
import { buildStats, formatSharePercent, stepShare, type PostStatsRow } from "@/lib/stats";
import {
  buildZernioAutomations,
  defaultKeywordBotDraft,
  keywordBotMatches,
  keywordLogReason,
  withLiveAccountName,
} from "@/lib/keyword-bots";
import { draftToRow, saveAndSync, syncBotToZernio, type KeywordBotRow } from "@/lib/keyword-bots.server";

afterEach(() => vi.unstubAllGlobals());

describe("статистика", () => {
  it("малая доля не превращается в 0%", () => {
    expect(formatSharePercent(stepShare(1, 4333)!, "ru")).toBe("0,02");
    expect(formatSharePercent(stepShare(3, 4960)!, "ru")).toBe("0,06");
    expect(formatSharePercent(0.001, "ru")).toBe("<0,01");
    expect(formatSharePercent(0, "ru")).toBe("0");
    expect(formatSharePercent(25, "en")).toBe("25");
  });

  const now = new Date("2026-12-29T12:00:00Z");
  const row = (id: string, extra: Partial<PostStatsRow>): PostStatsRow => ({
    zernio_post_id: id, platform: "instagram", published_at: null, code_word: null, views: 1000,
    comments: 1, completion_rate: null, avg_watch_ms: null, code_word_comments: null,
    analytics_state: "ok", comments_state: "unavailable", fetched_at: now.toISOString(), ...extra,
  });

  it("недоступные метрики остаются пустыми", () => {
    const s = buildStats({ periodDays: 7, now, posts: [{ zernioPostId: "a", platform: "instagram", publishedAt: "2026-12-28T10:00:00Z" }], rows: [row("a", {})] });
    expect(s.extra).toMatchObject({ saves: null, shares: null, avgWatchMs: null, completionRate: null });
    expect(s.extra!.feed.unknown).toBe(1);
  });

  it("считает сохранения, репосты, время, режимы, слоты и кодовые слова", () => {
    const s = buildStats({
      periodDays: 7, now,
      posts: [
        { zernioPostId: "a", platform: "instagram", publishedAt: "2026-12-28T05:00:00Z", feedMode: "trial" },
        { zernioPostId: "b", platform: "instagram", publishedAt: "2026-12-28T16:00:00Z", feedMode: "feed" },
      ],
      rows: [
        row("a", { saves: 5, shares: 2, avg_watch_ms: 4000, code_word: "OKI", comments_state: "ok", code_word_comments: 2 }),
        row("b", { views: 3000, saves: 1, shares: 0, avg_watch_ms: 8000 }),
      ],
    });
    expect(s.extra).toMatchObject({ saves: 6, shares: 2, avgWatchMs: 7000 });
    expect(s.extra!.feed.trial).toEqual({ posts: 1, views: 1000, avgViews: 1000 });
    expect(s.extra!.feed.feed.avgViews).toBe(3000);
    expect(s.extra!.slots.map((x) => x.id)).toEqual(["morning", "evening"]);
    expect(s.extra!.codeWords).toEqual([{ word: "OKI", posts: 1, views: 1000, hits: 2 }]);
  });
});

describe("автоматизация кодовых слов", () => {
  const base = {
    ...defaultKeywordBotDraft("ru", { platform: "instagram", id: "acc_1", username: "old.name" }),
    keywords: ["ОКИ", "OKI"], useWorkshopWords: false, linkUrl: "https://xreels.one", id: "b1",
  };

  it("берёт актуальное имя по стабильному ID", () => {
    const live = withLiveAccountName(base, [{ id: "acc_1", platform: "instagram", username: "new.name" }]);
    expect(live.accountUsername).toBe("new.name");
    expect(live.accountId).toBe("acc_1");
    expect(withLiveAccountName(base, [{ id: "other", platform: "instagram", username: "x" }]).accountUsername).toBe("old.name");
  });

  it("ОКИ и OKI без учёта регистра и пробелов", () => {
    for (const text of ["оки", "ОКИ", "  Оки  ", "oki", " Oki\n"]) {
      expect(keywordBotMatches(base, base.keywords, text, "comment")).toBe(true);
    }
    expect(keywordBotMatches(base, base.keywords, "хочу оки", "comment")).toBe(false);
    expect(keywordBotMatches({ ...base, exactMatch: false }, base.keywords, "хочу оки!", "comment")).toBe(true);
    expect(keywordBotMatches({ ...base, exactMatch: false }, base.keywords, "окислить", "comment")).toBe(false);
  });

  it("различает комментарий и директ", () => {
    expect(keywordBotMatches(base, base.keywords, "оки", "dm")).toBe(false);
    const dm = { ...base, trigger: "dm" as const };
    expect(keywordBotMatches(dm, dm.keywords, "оки", "dm")).toBe(true);
    expect(keywordBotMatches(dm, dm.keywords, "оки", "comment")).toBe(true);
  });

  it("отправляет ссылку один раз", () => {
    const dm = { ...base, trigger: "dm" as const, postsScope: "selected" as const, postIds: ["p1", "p2"] };
    const bodies = buildZernioAutomations(dm, { profileId: "p", keywords: dm.keywords });
    expect(bodies.every((b) => (b["repeatPolicy"] as { mode: string }).mode === "once")).toBe(true);
    expect(bodies.map((b) => b["alsoMatchInDms"])).toEqual([true, false]);
    expect(bodies.every((b) => b["accountId"] === "acc_1")).toBe(true);
  });

  it("объясняет ошибки журнала", () => {
    expect(keywordLogReason("failed", "Outside of allowed window")).toBe("window");
    expect(keywordLogReason("skipped", "already sent")).toBe("duplicate");
    expect(keywordLogReason("failed", "boom")).toBe("other");
    expect(keywordLogReason("sent", null)).toBeNull();
  });

  function mock() {
    const calls: Array<{ url: string; method: string; body: Record<string, unknown> | null }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
      return new Response(JSON.stringify({ automation: { id: "new1", accountId: "acc_1" } }), { status: method === "POST" ? 201 : 200 });
    }));
    return calls;
  }

  it("при смене аккаунта пересоздаёт правило на новом ID", async () => {
    const calls = mock();
    const row = { ...draftToRow({ ...base, accountId: "acc_2" }), id: "b1", user_id: "u", zernio_automation_ids: ["old1"], synced_keywords: [], sync_error: null, created_at: "" } as KeywordBotRow;
    const q: Record<string, unknown> = {};
    q["update"] = () => q;
    q["eq"] = () => q;
    const admin = { from: () => q } as never;
    const res = await saveAndSync({ admin, key: "k", userId: "u", row, workshopWords: [], profileId: async () => "p", previousAccountId: "acc_1" });
    expect(calls.map((c) => c.method)).toEqual(["DELETE", "POST"]);
    expect(calls[1]!.body!["accountId"]).toBe("acc_2");
    expect(res.zernio_automation_ids).toEqual(["new1"]);
  });

  it("снимает привязку к публикации при переходе на все публикации", async () => {
    const calls = mock();
    await syncBotToZernio("k", base, ["z1"], { profileId: "p", keywords: base.keywords, unbindPost: true });
    expect(calls[0]!.body!["platformPostId"]).toBeNull();
  });
});
