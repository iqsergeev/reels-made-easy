import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultKeywordBotDraft } from "@/lib/keyword-bots";
import {
  runKeywordBotFollowups,
  syncBotToZernio,
  syncErrorCode,
  type KeywordBotRow,
} from "@/lib/keyword-bots.server";

type Call = { url: string; method: string; body: Record<string, unknown> | null };

function mockFetch(handler: (c: Call) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const c = {
        url: String(url),
        method: init?.method ?? "GET",
        body: init?.body ? JSON.parse(String(init.body)) : null,
      };
      calls.push(c);
      const r = handler(c);
      return new Response(JSON.stringify(r.body), { status: r.status });
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

const draft = {
  ...defaultKeywordBotDraft("ru", { platform: "instagram", id: "acc_1", username: "alex" }),
  keywords: ["ДОСТУП"],
  linkUrl: "https://x.ru/g",
  id: "b1",
};

describe("syncBotToZernio (mock Zernio, nothing real is sent)", () => {
  it("creates an automation when there is none", async () => {
    const calls = mockFetch(() => ({ status: 201, body: { automation: { id: "z1" } } }));
    const res = await syncBotToZernio("k", draft, [], { profileId: "p1", keywords: ["ДОСТУП"] });
    expect(res).toEqual({ ids: ["z1"], error: null });
    expect(calls[0]).toMatchObject({
      method: "POST",
      url: "https://zernio.com/api/v1/comment-automations",
    });
    expect(calls[0]!.body).toMatchObject({
      profileId: "p1",
      accountId: "acc_1",
      keywords: ["ДОСТУП"],
    });
  });
  it("patches existing, deletes surplus, recreates a missing one", async () => {
    const calls = mockFetch((c) => {
      if (c.method === "PATCH" && c.url.endsWith("/z1")) return { status: 200, body: {} };
      if (c.method === "PATCH" && c.url.endsWith("/z2")) return { status: 404, body: {} };
      if (c.method === "POST") return { status: 201, body: { automation: { id: "z9" } } };
      return { status: 200, body: {} };
    });
    const res = await syncBotToZernio(
      "k",
      { ...draft, postsScope: "selected", postIds: ["m1", "m2"] },
      ["z1", "z2", "z3"],
      {
        profileId: "p1",
        keywords: ["ДОСТУП"],
      },
    );
    expect(res).toEqual({ ids: ["z1", "z9"], error: null });
    expect(calls.map((c) => c.method)).toEqual(["PATCH", "PATCH", "POST", "DELETE"]);
    expect(calls[0]!.body).not.toHaveProperty("profileId");
    expect(calls.at(-1)!.url).toMatch(/\/z3$/);
  });
  it("maps a missing inbox add-on to a short code", async () => {
    mockFetch(() => ({ status: 403, body: { error: "Inbox addon required" } }));
    const res = await syncBotToZernio("k", draft, [], { profileId: "p1", keywords: ["ДОСТУП"] });
    expect(res.error).toBe("inbox_addon");
    expect(syncErrorCode({ status: 0, body: {} })).toBe("unavailable");
    expect(syncErrorCode({ status: 403, body: { code: "INBOX_REQUIRED" } })).toBe("inbox_addon");
    expect(
      syncErrorCode({
        status: 403,
        body: { code: "insufficient_permissions", required_group: "messages" },
      }),
    ).toBe("key_permissions");
    expect(syncErrorCode({ status: 402, body: { code: "workspace_billing_required" } })).toBe(
      "billing_required",
    );
    expect(syncErrorCode({ status: 403, body: { code: "feature_not_available" } })).toBe(
      "feature_not_available",
    );
    expect(syncErrorCode({ status: 403, body: {} })).toBe("http_403");
  });
});

function fakeAdmin(rows: KeywordBotRow[], done: Array<{ log_id: string; kind: string }> = []) {
  const upserts: unknown[] = [];
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    const result = () => {
      if (table === "keyword_bots") return { data: rows, error: null };
      if (table === "keyword_bot_followups") return { data: done, error: null };
      return { data: null, error: null };
    };
    for (const m of ["select", "eq", "in", "gte", "order", "limit", "update"]) q[m] = () => q;
    q["maybeSingle"] = async () => ({ data: null, error: null });
    q["upsert"] = async (v: unknown) => {
      upserts.push(v);
      return { error: null };
    };
    q["then"] = (resolve: (v: unknown) => unknown) => resolve(result());
    return q;
  };
  return { admin: { from: chain } as never, upserts };
}

const row = (p: Partial<KeywordBotRow> = {}): KeywordBotRow => ({
  id: "b1",
  user_id: "u",
  name: "",
  platform: "instagram",
  zernio_account_id: "acc_1",
  account_username: "alex",
  trigger: "comment",
  match_any: false,
  keywords: ["ДОСТУП"],
  exact_match: true,
  use_workshop_words: false,
  posts_scope: "all",
  post_ids: [],
  check_follow: true,
  follow_text: "",
  dm_text: "Держи",
  link_url: "https://x.ru/g",
  link_title: "Забрать",
  comment_replies: [],
  reminder_enabled: true,
  reminder_text: "Напоминаю",
  extra_enabled: false,
  extra_text: "",
  extra_delay_minutes: 60,
  is_active: true,
  zernio_automation_ids: ["z1"],
  synced_keywords: ["ДОСТУП"],
  sync_error: null,
  created_at: "2026-11-30T00:00:00.000Z",
  ...p,
});

describe("runKeywordBotFollowups (mock Zernio)", () => {
  it("sends a reminder only to people who tapped the follow button, skips the rest", async () => {
    const now = new Date("2026-11-30T10:30:00.000Z");
    const calls = mockFetch((c) => {
      if (c.url.includes("/logs"))
        return {
          status: 200,
          body: {
            logs: [
              {
                id: "l1",
                commenterId: "u1",
                status: "sent",
                audienceOutcome: "gate_passed",
                createdAt: "2026-11-30T10:00:00.000Z",
              },
              {
                id: "l2",
                commenterId: "u2",
                status: "sent",
                source: "comment",
                createdAt: "2026-11-30T10:00:00.000Z",
              },
            ],
            pagination: { hasMore: false },
          },
        };
      if (c.url.includes("/inbox/conversations?"))
        return { status: 200, body: { data: [{ id: "c1", participantId: "u1" }] } };
      if (c.url.includes("/inbox/conversations/c1/messages"))
        return { status: 200, body: { success: true } };
      return { status: 404, body: {} };
    });
    const { admin, upserts } = fakeAdmin([row()]);
    const report = await runKeywordBotFollowups(admin, "k", now);
    expect(report).toMatchObject({ bots: 1, sent: 1, skipped: 1, failed: 0 });
    const send = calls.find((c) => c.method === "POST");
    expect(send!.body).toMatchObject({
      accountId: "acc_1",
      message: "Напоминаю",
      buttons: [{ url: "https://x.ru/g" }],
    });
    expect(upserts).toEqual([
      expect.objectContaining({ log_id: "l1", kind: "reminder", status: "sent" }),
      expect.objectContaining({
        log_id: "l2",
        kind: "reminder",
        status: "skipped",
        error: "no_consent",
      }),
    ]);
  });
  it("does nothing without the Zernio key", async () => {
    const { admin } = fakeAdmin([row()]);
    expect(await runKeywordBotFollowups(admin, undefined)).toEqual({
      bots: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      resynced: 0,
    });
  });
});

describe("loadWorkshopWords: слова «Цеха» идут в «Кодовые слова» одним источником", () => {
  function fakeDb(tables: Record<string, unknown[]>) {
    const asked: string[] = [];
    const db = {
      from(table: string) {
        asked.push(table);
        const rows = tables[table] ?? [];
        const q: Record<string, unknown> = {};
        for (const m of ["select", "eq", "neq", "gte", "in", "order", "limit"]) q[m] = () => q;
        q["maybeSingle"] = async () => ({ data: rows[0] ?? null });
        q["then"] = (res: (v: unknown) => unknown) => res({ data: rows });
        return q;
      },
    };
    return { db: db as never, asked };
  }

  it("берёт слово из заготовки цеха, ещё не собранной в ролик", async () => {
    const { loadWorkshopWords } = await import("@/lib/keyword-bots.server");
    const { db, asked } = fakeDb({
      profiles: [{ code_word: "ОБЩЕЕ", code_word_mode: "single" }],
      workshop_drafts: [{ code_word: "гайд" }, { code_word: "ЧЕКЛИСТ" }],
      reel_batches: [{ id: "b1" }],
      reel_batch_assets: [{ code_word: "ГАЙД" }, { code_word: "СТАРОЕ" }],
    });
    const words = await loadWorkshopWords(db, "u1");
    expect(asked).toContain("workshop_drafts");
    expect(words).toEqual(["ОБЩЕЕ", "ГАЙД", "ЧЕКЛИСТ", "СТАРОЕ"]);
  });
});
