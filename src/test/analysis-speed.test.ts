import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANALYSIS_REELS_FOR_MODEL,
  BRAND_PROFILE_TARGET,
  analysisGate,
  analysisInstructions,
  buildAnalysisInput,
  type AnalysisReel,
} from "@/lib/account-analysis";
import {
  ANALYSIS_MODEL_MAX_TOKENS,
  ANALYSIS_MODEL_TIMEOUT_MS,
  classifyAnalysisError,
  runAnalysisJob,
  safeErrorMessage,
  type AnalysisDeps,
} from "@/lib/account-analysis.server";
import { __setXaiTestDeps } from "@/lib/ai-client.server";

type Write = { table: string; op: string; payload: unknown };

function fakeDb(writes: Write[]) {
  const q = () => {
    const c: Record<string, unknown> = {};
    Object.assign(c, {
      select: () => c, eq: () => c, order: () => c, in: () => c,
      limit: () => Promise.resolve({ data: [], error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      then: (r: (v: unknown) => void) => r({ data: [], error: null }),
    });
    return c;
  };
  return {
    from: (table: string) => ({
      ...q(),
      update: (p: unknown) => {
        writes.push({ table, op: "update", payload: p });
        const c: Record<string, unknown> = {};
        Object.assign(c, { eq: () => c, select: () => Promise.resolve({ data: [{}], error: null }), then: (r: (v: unknown) => void) => r({ error: null }) });
        return c;
      },
      upsert: (p: unknown) => {
        writes.push({ table, op: "upsert", payload: p });
        return Promise.resolve({ error: null });
      },
    }),
  } as unknown as AnalysisDeps["admin"];
}

const reels: AnalysisReel[] = Array.from({ length: 25 }, (_, i) => ({
  mediaId: "m" + i,
  permalink: "https://www.instagram.com/reel/R" + i + "/",
  caption: "Подпись " + i,
  publishedAt: new Date(Date.UTC(2026, 11, 12) - i * 86400_000).toISOString(),
  views: 1000 - i, reach: 900, saved: 10, likes: 5, comments: 1, shares: 1,
}));

function deps(writes: Write[], over: Partial<AnalysisDeps> = {}): AnalysisDeps {
  return {
    admin: fakeDb(writes),
    access: async () => "ok",
    isAdmin: async () => false,
    ownKey: async () => "user-own-key",
    workspace: async () => ({ profileId: "p", accounts: [{ id: "acc1", username: "demo", followers: 100 }] }),
    connectUrl: async () => "https://example.com",
    fetchData: async () => ({ state: "ok", reels, followers: 100, audience: null, growth: [], timings: { reelsMs: 1200, audienceMs: 300, followersMs: 250 } }),
    bioSources: async () => ({ memory: null, onboarding: null }),
    callModel: async () => ({ text: "x", model: "grok-4.7" }),
    now: () => new Date(),
    ...over,
  };
}

const updates = (writes: Write[]) => writes.filter((w) => w.table === "account_analyses" && w.op === "update").map((w) => w.payload as Record<string, unknown>);
const answer = "1. Кто автор и ниша\nАвтор коротких роликов (" + reels[0]!.permalink + ").\n" + "Подробный вывод про форматы и тон. ".repeat(12);

describe("«Разбор аккаунта» 1.480: быстрее и понятнее", () => {
  const prevKey = process.env["OKI_XAI_API_KEY"];
  beforeEach(() => { process.env["OKI_XAI_API_KEY"] = "test-only-not-a-key"; });
  afterEach(() => { process.env["OKI_XAI_API_KEY"] = prevKey ?? ""; __setXaiTestDeps({ transport: null, paidCheck: null }); });

  it("модели уходят 18 рилсов, ответ просим до ~4 800 символов, лимит ожидания 10 минут", () => {
    expect(ANALYSIS_REELS_FOR_MODEL).toBe(18);
    expect(BRAND_PROFILE_TARGET).toBeGreaterThanOrEqual(4000);
    expect(BRAND_PROFILE_TARGET).toBeLessThanOrEqual(5000);
    expect(ANALYSIS_MODEL_MAX_TOKENS).toBeLessThanOrEqual(6000);
    expect(ANALYSIS_MODEL_TIMEOUT_MS).toBe(600_000);
    expect(ANALYSIS_MODEL_TIMEOUT_MS).toBeLessThan(15 * 60_000);
    const { input } = buildAnalysisInput({ username: "demo", followers: 100, reels });
    expect(input).toContain("18.");
    expect(input).not.toContain("19.");
    const ins = analysisInstructions();
    expect(ins).toContain(String(BRAND_PROFILE_TARGET));
    expect(ins).toContain("на «ты»");
    expect(ins).toContain("короткое тире");
    expect(ins).toContain("сразу в скобках ставь его ссылку");
    expect(ins).not.toMatch(/[\u2014\u2013]/);
  });

  it("потоковый ответ: черновик пишется в строку, в конце - completed с длительностью шагов", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    __setXaiTestDeps({
      paidCheck: async () => true,
      transport: async ({ body, onSse, timeoutMs }) => {
        bodies.push({ ...body, timeoutMs });
        const parts = [answer.slice(0, 80), answer.slice(80, 200), answer.slice(200)];
        for (const p of parts) {
          onSse?.(JSON.stringify({ choices: [{ delta: { content: p } }] }));
          await new Promise((r) => setTimeout(r, 1100));
        }
        return { status: 200 };
      },
    });
    const writes: Write[] = [];
    const { realCallModel } = await import("@/lib/account-analysis.server");
    const status = await runAnalysisJob("u1", { id: "acc1", username: "demo" }, "k", deps(writes, { callModel: realCallModel }));
    expect(status).toBe("completed");
    expect(bodies[0]!["stream"]).toBe(true);
    expect(bodies[0]!["model"]).toBe("grok-4.7");
    expect(bodies[0]!["max_tokens"]).toBe(ANALYSIS_MODEL_MAX_TOKENS);
    expect(bodies[0]!["timeoutMs"]).toBe(600_000);
    const partials = updates(writes).filter((u) => u["status"] === undefined && ((u["stats"] as { run?: { partial?: string | null } })?.run?.partial ?? ""));
    expect(partials.length).toBeGreaterThanOrEqual(1);
    const done = updates(writes).find((u) => u["status"] === "completed")!;
    const run = (done["stats"] as { run: { ok: boolean; steps: Record<string, number>; totalMs: number } }).run;
    expect(run.ok).toBe(true);
    expect(run.steps["reelsMs"]).toBe(1200);
    expect(run.steps["audienceMs"]).toBe(300);
    expect(run.steps["followersMs"]).toBe(250);
    expect(typeof run.steps["llm"]).toBe("number");
    expect((done["stats"] as { run: { partial: unknown } }).run.partial).toBeNull();
  });

  it("таймаут модели: причина timeout, черновик сохранён, код ошибки timeout", async () => {
    __setXaiTestDeps({
      paidCheck: async () => true,
      transport: async ({ onSse }) => {
        onSse?.(JSON.stringify({ choices: [{ delta: { content: answer.slice(0, 120) } }] }));
        throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
      },
    });
    const writes: Write[] = [];
    const { realCallModel } = await import("@/lib/account-analysis.server");
    const status = await runAnalysisJob("u1", { id: "acc1", username: "demo" }, "k", deps(writes, { callModel: realCallModel }));
    expect(status).toBe("failed");
    const f = updates(writes).find((u) => u["status"] === "failed")!;
    expect(f["error"]).toBe("timeout");
    const run = (f["stats"] as { run: { fail: { kind: string; step: string }; partial: string | null } }).run;
    expect(run.fail.kind).toBe("timeout");
    expect(run.fail.step).toBe("llm");
    expect(run.partial).toContain("Кто автор");
  });

  it("HTTP 402 модели отличает от подписки и не повторяет запрос ни на какой модели", async () => {
    const transport = vi.fn(async () => ({ status: 402, json: { error: "private-support-detail" } }));
    __setXaiTestDeps({ paidCheck: async () => true, transport });
    const writes: Write[] = [];
    const { realCallModel } = await import("@/lib/account-analysis.server");
    expect(await runAnalysisJob("u1", { id: "acc1", username: "demo" }, "k", deps(writes, { callModel: realCallModel }))).toBe("failed");
    expect(transport).toHaveBeenCalledTimes(1);
    const failed = updates(writes).find((u) => u["status"] === "failed");
    expect(failed).toMatchObject({ error: "ai_402", stats: { run: { fail: {
      kind: "billing_unavailable", step: "llm", message: "analysis provider billing unavailable",
    } } } });
    expect(JSON.stringify(failed)).not.toContain("private-support-detail");
    const { XaiHttpError } = await import("@/lib/ai-client.server");
    expect(classifyAnalysisError(new XaiHttpError(402), "fetch_reels").kind).toBe("provider");
  });

  it("ошибка сервера ИИ - model, сбой сервиса статистики - provider, пустой ответ - parse", async () => {
    const { XaiHttpError } = await import("@/lib/ai-client.server");
    let writes: Write[] = [];
    await runAnalysisJob("u1", { id: "acc1", username: "demo" }, "k", deps(writes, { callModel: async () => { throw new XaiHttpError(503); } }));
    let run = (updates(writes).find((u) => u["status"] === "failed")!["stats"] as { run: { fail: { kind: string } } }).run;
    expect(run.fail.kind).toBe("model");

    writes = [];
    await runAnalysisJob("u1", { id: "acc1", username: "demo" }, "k", deps(writes, { fetchData: async () => { throw new Error("fetch failed"); } }));
    run = (updates(writes).find((u) => u["status"] === "failed")!["stats"] as { run: { fail: { kind: string } } }).run;
    expect(run.fail.kind).toBe("provider");

    writes = [];
    await runAnalysisJob("u1", { id: "acc1", username: "demo" }, "k", deps(writes, { callModel: async () => ({ text: "коротко", model: "grok-4.7" }) }));
    const f = updates(writes).find((u) => u["status"] === "failed")!;
    expect(f["error"]).toBe("empty_answer");
    expect((f["stats"] as { run: { fail: { kind: string } } }).run.fail.kind).toBe("parse");
  });

  it("сообщение об ошибке без секретов", () => {
    const m = safeErrorMessage(new Error("bad Authorization: Bearer abc.def.ghi key=xr_1234567890 https://api.example.com/x?token=zzz"));
    expect(m).not.toContain("abc.def");
    expect(m).not.toContain("xr_1234567890");
    expect(m).not.toContain("token=zzz");
    expect(classifyAnalysisError(new Error("xai timeout"), "llm").kind).toBe("timeout");
  });

  it("сутки ожидания - только после удачного разбора; после ошибки можно сразу снова", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    expect(analysisGate({ status: "failed", started_at: "2026-12-14T23:00:00Z", analyzed_at: null }, now).ok).toBe(true);
    expect(analysisGate({ status: "completed", started_at: "2026-12-14T20:00:00Z", analyzed_at: "2026-12-14T20:05:00Z" }, now).ok).toBe(false);
  });
});
