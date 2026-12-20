import { afterEach, describe, expect, it, vi } from "vitest";
import { chatAccountAnalysis, type AnalysisDeps } from "@/lib/account-analysis.server";
import { localProductHookAnswer, productHookDraft, waitForChatAccountAnalysis, type ChatAnalysisInput } from "@/lib/chat-account-analysis";

const NOW = new Date("2026-12-15T12:00:00Z");
const selectedId = "selected-ig";
const firstId = "first-in-list";
const brand = [
  "1. Кто автор и ниша",
  "Автор рассказывает о керамике.",
  "3. Форматы, что заходит и почему",
  "- Сушка кружек крупным планом (https://www.instagram.com/reel/demo/).",
  "8. Что делать и чего избегать",
  "- Покажи первый шаг. [Посторонняя кнопка](cabinet:socials)",
].join("\n");

type Data = Record<string, Array<Record<string, unknown>>>;
function fixture(data: Data, settings: { rpc?: unknown; errorTable?: string } = {}) {
  const calls: { table: string; args: unknown[] }[] = [];
  const rpc = vi.fn(async () => ({
    data: settings.rpc === undefined ? "claimed" : settings.rpc,
    error: null,
  }));
  const db = {
    from: (table: string) => {
      const c: Record<string, (a?: string, b?: unknown) => unknown | Promise<unknown>> = {};
      const filters: [string, unknown][] = [];
      c["select"] = () => c;
      c["eq"] = (a, b) => {
        if (a) filters.push([a, b]);
        return c;
      };
      c["update"] = () => c;
      c["maybeSingle"] = async () => {
        calls.push({ table, args: filters.slice() });
        return {
          data: data[table]?.find((r) => filters.every(([k, v]) => r[k] === v)) ?? null,
          error: table === settings.errorTable ? { code: "08006" } : null,
        };
      };
      return c;
    },
    rpc,
  };
  const fetchData = vi.fn<AnalysisDeps["fetchData"]>().mockResolvedValue({ state: "pending" });
  const callModel = vi.fn<AnalysisDeps["callModel"]>();
  const ownKey = vi.fn<AnalysisDeps["ownKey"]>().mockResolvedValue("mock-key");
  const jobs: Promise<unknown>[] = [];
  const deps: AnalysisDeps = {
    admin: db as never,
    access: async () => "ok",
    isAdmin: async () => false,
    ownKey,
    workspace: vi.fn().mockResolvedValue({
      profileId: "my",
      accounts: [
        { id: firstId, username: "first" },
        { id: selectedId, username: "chosen" },
      ],
    }),
    connectUrl: vi.fn(),
    fetchData,
    bioSources: async () => ({ memory: null, onboarding: null }),
    callModel,
    keepRunning: (job) => {
      jobs.push(job);
    },
    now: () => NOW,
  };
  const run = (action: ChatAnalysisInput["action"] = "start", accountId = selectedId) =>
    chatAccountAnalysis(db as never, "owner", deps, { action, accountId, lang: "ru" });
  return { calls, db, rpc, deps, ownKey, fetchData, callModel, jobs, run };
}
const account = (id: string, username: string, platform = "instagram", user_id = "owner") => ({
  user_id,
  platform,
  zernio_account_id: id,
  username,
});
const report = (id: string, status = "completed", ageMs = 3_600_000, user_id = "owner") => ({
  user_id,
  account_key: `instagram:${id}`,
  status,
  brand_profile: brand,
  analyzed_at: new Date(NOW.getTime() - ageMs).toISOString(),
  started_at: new Date(NOW.getTime() - ageMs).toISOString(),
  stats: { reels: 4, views: 1720, saved: 14 },
});
const linked = [account(firstId, "first"), account(selectedId, "chosen")];

afterEach(() => vi.useRealTimers());

describe("selected account chat analysis", () => {
  it("uses the chosen account's fresh report, without key/provider reads, new analysis or link commands", async () => {
    const f = fixture({
      social_accounts: linked,
      account_analyses: [
        { ...report(firstId), brand_profile: "Unrelated report" },
        { ...report(selectedId, "completed", 0, "another"), brand_profile: "PRIVATE OTHER OWNER" },
        report(selectedId),
      ],
    });
    const result = await f.run();
    expect(result).toMatchObject({ accountId: selectedId, state: "ready" });
    if (result.state !== "ready") throw new Error("expected saved result");
    expect(result.summary).toContain("@chosen");
    expect(result.summary).toContain("Роликов в разборе: 4");
    expect(result.summary).toContain("Что заходит: Сушка кружек крупным планом.");
    expect(result.summary).toContain("Что попробовать: Покажи первый шаг.");
    expect(result.summary).not.toMatch(
      /cabinet:|https:|OTHER OWNER|Unrelated|@first|Посторонняя кнопка/,
    );
    expect(f.calls).toContainEqual({
      table: "account_analyses",
      args: [
        ["user_id", "owner"],
        ["account_key", "instagram:" + selectedId],
      ],
    });
    expect(f.ownKey).not.toHaveBeenCalled();
    expect(f.deps.workspace).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
    expect(f.callModel).not.toHaveBeenCalled();
  });

  it.each([
    [account("other", "other", "instagram", "another"), "other"],
    [account("tiktok-only", "tiktok", "tiktok"), "tiktok-only"],
  ] as const)("rejects an ID that isn't the user's connected Instagram: %j", async (row, id) => {
    const f = fixture({ social_accounts: [...linked, row], account_analyses: [report(id)] });
    expect(await f.run("start", id)).toEqual({
      accountId: id,
      state: "unavailable",
      reason: "no_account",
    });
    expect(f.calls.some((q) => q.table === "account_analyses")).toBe(false);
    expect(f.ownKey).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("does not choose the first provider account when the selected one is gone", async () => {
    const f = fixture({ social_accounts: linked });
    f.deps.selectedInstagram = vi.fn().mockResolvedValue({ id: firstId, username: "first" });
    expect(await f.run()).toEqual({
      accountId: selectedId,
      state: "unavailable",
      reason: "no_account",
    });
    expect(f.deps.selectedInstagram).toHaveBeenCalledExactlyOnceWith(
      "mock-key",
      "owner",
      selectedId,
    );
    expect(f.deps.workspace).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("claims and fetches exactly the chosen non-primary account", async () => {
    const f = fixture({ social_accounts: linked, account_analyses: [report(firstId)] });
    expect(await f.run()).toMatchObject({ accountId: selectedId, state: "pending" });
    expect(f.rpc).toHaveBeenCalledExactlyOnceWith("account_analysis_claim", {
      p_user: "owner",
      p_key: "instagram:" + selectedId,
      p_username: "chosen",
    });
    await Promise.all(f.jobs);
    expect(f.fetchData).toHaveBeenCalledExactlyOnceWith("mock-key", {
      id: selectedId,
      username: "chosen",
    });
  });

  it("reads legacy exact-match profiles but never runs a job when polling status", async () => {
    const f = fixture({
      profiles: [{ user_id: "owner", zernio_account_id: selectedId, instagram_username: "legacy" }],
    });
    expect(await f.run("status")).toEqual({ accountId: selectedId, state: "idle" });
    expect(f.calls).toContainEqual({
      table: "profiles",
      args: [
        ["user_id", "owner"],
        ["zernio_account_id", selectedId],
      ],
    });
    expect(f.ownKey).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it.each([
    { error: "ai_402", kind: "model" },
    { error: "ai_402", kind: "billing_unavailable" },
  ])("returns an explicit safe billing cause for $kind without re-claiming the recent job", async ({ error, kind }) => {
    const f = fixture({ social_accounts: linked, account_analyses: [{
      ...report(selectedId, "failed", 6_000),
      error, brand_profile: null, updated_at: NOW.toISOString(),
      stats: { run: { fail: { kind, step: "llm", message: "private-support-detail", at: NOW.toISOString() } } },
    }] });
    const expected = { accountId: selectedId, state: "failed", reason: "billing_unavailable" };
    expect(await f.run("status")).toEqual(expected);
    expect(await f.run("start")).toEqual(expected);
    expect(f.ownKey).not.toHaveBeenCalled();
    expect(f.deps.workspace).not.toHaveBeenCalled();
    expect(f.rpc).not.toHaveBeenCalled();
    expect(f.callModel).not.toHaveBeenCalled();
  });

  it("returns only an actual previous report of the selected account with its original date, not partial work", async () => {
    const former = report(selectedId, "failed", 26 * 60 * 60_000);
    const f = fixture({ social_accounts: linked, account_analyses: [
      { ...report(firstId), brand_profile: "Другой аккаунт" },
      { ...former, error: "ai_402", stats: { run: { partial: "Неоконченный ответ модели", fail: { kind: "billing_unavailable", at: NOW.toISOString() } } } },
    ] });
    const result = await f.run();
    expect(result).toMatchObject({ state: "failed", reason: "billing_unavailable", previous: {
      analyzedAt: former.analyzed_at, summary: expect.stringContaining("Разбор @chosen"),
    } });
    expect(JSON.stringify(result)).not.toMatch(/Другой аккаунт|Неоконченный ответ|first|402|Роликов в разборе/u);
    expect(f.rpc).not.toHaveBeenCalled();
    const noDate = fixture({ social_accounts: linked, account_analyses: [
      { ...former, analyzed_at: null, error: "ai_402" },
    ] });
    expect(await noDate.run("status")).toEqual({ accountId: selectedId, state: "failed", reason: "billing_unavailable" });
  });

  it("an explicit click after a billing pause can check for recovery", async () => {
    const older = new Date(NOW.getTime() - 16 * 60_000).toISOString();
    const f = fixture({ social_accounts: linked, account_analyses: [{
      ...report(selectedId, "failed", 16 * 60_000),
      error: "ai_402", brand_profile: null, updated_at: older,
      stats: { run: { fail: { kind: "billing_unavailable", at: older } } },
    }] });
    expect(await f.run("status")).toMatchObject({ state: "failed", reason: "billing_unavailable" });
    expect(f.rpc).not.toHaveBeenCalled();
    expect(await f.run("start")).toMatchObject({ state: "pending" });
    expect(f.rpc).toHaveBeenCalledOnce();
    await Promise.all(f.jobs);
  });

  it("does not start while an existing analysis is running, and reports real analysis expiry", async () => {
    const running = fixture({
      social_accounts: linked,
      account_analyses: [report(selectedId, "running", 15_000)],
    });
    expect(await running.run()).toMatchObject({ state: "pending" });
    expect(running.ownKey).not.toHaveBeenCalled();
    expect(running.rpc).not.toHaveBeenCalled();
    const stale = fixture({
      social_accounts: linked,
      account_analyses: [report(selectedId, "running", 16 * 60_000)],
    });
    expect(await stale.run("status")).toEqual({
      accountId: selectedId,
      state: "failed",
      reason: "timeout",
    });
    expect(stale.rpc).not.toHaveBeenCalled();
  });

  it("does not run when a concurrent request already claimed the job", async () => {
    const f = fixture({ social_accounts: linked }, { rpc: null });
    expect(await f.run()).toMatchObject({ state: "pending" });
    expect(f.rpc).toHaveBeenCalledOnce();
    expect(f.fetchData).not.toHaveBeenCalled();
  });

  it("does not read linked accounts when the existing subscription gate is closed", async () => {
    const f = fixture({ social_accounts: linked });
    f.deps.access = async () => "subscription";
    expect(await f.run()).toEqual({
      accountId: selectedId,
      state: "unavailable",
      reason: "subscription",
    });
    expect(f.calls).toEqual([]);
  });

  it("does not treat a failed database read as proof of a link", async () => {
    const f = fixture({ social_accounts: linked }, { errorTable: "social_accounts" });
    expect(await f.run()).toEqual({ accountId: selectedId, state: "unavailable", reason: "load" });
    expect(f.rpc).not.toHaveBeenCalled();
  });

  it("does not wait forever for provider verification or queue after its deadline", async () => {
    vi.useFakeTimers();
    const f = fixture({ social_accounts: linked });
    let finish!: (account: { id: string; username: string }) => void;
    f.deps.selectedInstagram = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const answer = f.run();
    await vi.advanceTimersByTimeAsync(10_001);
    expect(await answer).toEqual({ accountId: selectedId, state: "unavailable", reason: "load" });
    finish({ id: selectedId, username: "chosen" });
    await Promise.resolve();
    expect(f.rpc).not.toHaveBeenCalled();
  });
});

describe("chat status polling", () => {
  const pending = { accountId: selectedId, state: "pending" as const, startedAt: null };
  it("polls only the captured account and returns the completed answer", async () => {
    const ready = {
      accountId: selectedId,
      state: "ready" as const,
      summary: "Готово",
      analyzedAt: null,
    };
    const request = vi.fn().mockResolvedValueOnce(pending).mockResolvedValueOnce(ready);
    await expect(
      waitForChatAccountAnalysis(request, selectedId, { intervalMs: 1 }),
    ).resolves.toEqual(ready);
    expect(request.mock.calls).toEqual([
      [{ accountId: selectedId, action: "status", lang: "ru" }],
      [{ accountId: selectedId, action: "status", lang: "ru" }],
    ]);
  });
  it("never applies a response for a different account", async () => {
    const request = vi.fn().mockResolvedValue({ ...pending, accountId: firstId });
    await expect(waitForChatAccountAnalysis(request, selectedId)).resolves.toEqual({
      accountId: selectedId,
      state: "unavailable",
      reason: "load",
    });
  });
  it("stops waiting when the user changes chat or account", async () => {
    const c = new AbortController();
    const request = vi.fn(() => new Promise<never>(() => {}));
    const poll = waitForChatAccountAnalysis(request, selectedId, { signal: c.signal });
    await Promise.resolve();
    c.abort();
    await expect(poll).rejects.toMatchObject({ name: "AbortError" });
    expect(request).toHaveBeenCalledOnce();
  });
  it("stops by the deadline even if a status request stalls", async () => {
    vi.useFakeTimers();
    const request = vi.fn(() => new Promise<never>(() => {}));
    const poll = waitForChatAccountAnalysis(request, selectedId, { timeoutMs: 25 });
    await vi.advanceTimersByTimeAsync(30);
    await expect(poll).resolves.toEqual({ accountId: selectedId, state: "waiting_timeout" });
    expect(request).toHaveBeenCalledOnce();
  });
});


describe("аварийный текст о продукте", () => {
  it("не придумывает факты, спрашивает недостающие поля и готовит только три локальных хука", () => {
    expect(localProductHookAnswer(productHookDraft("ru"))?.text).toBe("Допиши в двух строках, что продаёшь и кому.");
    expect(localProductHookAnswer("Предложи хуки")).toBeNull();
    expect(localProductHookAnswer("Предложи три хука для Reels прямо в чате.\nЧто продаю:\nКому:")?.text).toBe(
      "Допиши в двух строках, что продаёшь и кому.",
    );
    const question = productHookDraft("ru").replace("Что продаю:", "Что продаю: Курс по керамике [ссылка](https://example.test/hidden)")
      .replace("Кому:", "Кому: начинающим мастерам (cabinet:studio)");
    const answer = localProductHookAnswer(question)?.text ?? "";
    expect(answer.split("\n")).toHaveLength(4);
    expect(answer).toContain("Черновые хуки (без разбора аккаунта)");
    expect(answer).toContain("Курс по керамике");
    expect(answer).toContain("начинающим мастерам");
    expect(answer).not.toMatch(/example|cabinet:|https:|hidden|гаранти|тысяч/i);
  });
});
