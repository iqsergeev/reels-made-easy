import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BRAND_PROFILE_MAX,
  analysisGate,
  buildAnalysisInput,
  clampProfile,
  filterProfileUrls,
  finalizeBrandProfile,
  linkifyProfile,
  parseAnalyticsPosts,
  validateBrandProfile,
  type AnalysisReel,
} from "@/lib/account-analysis";
import { realCallModel, runAnalysisJob, type AnalysisDeps } from "@/lib/account-analysis.server";
import { __setXaiTestDeps, XaiHttpError } from "@/lib/ai-client.server";

const R1 = "https://www.instagram.com/reel/AAA111/";
const R2 = "https://www.instagram.com/reel/BBB222/";
const reels: AnalysisReel[] = [
  { mediaId: "m1", permalink: R1, caption: "Когда приехал на свидание", publishedAt: "2026-12-01T10:00:00Z", views: 278000, reach: 250000, saved: 900, likes: 12000, comments: 300, shares: 5000 },
  { mediaId: "m2", permalink: R2, caption: "Монолог", publishedAt: "2026-12-05T10:00:00Z", views: 180, reach: 170, saved: 1, likes: 9, comments: 0, shares: 0 },
];

describe("account-analysis: чистые правила", () => {
  it("разбирает список постов: только Instagram, ссылки только на instagram.com", () => {
    const parsed = parseAnalyticsPosts({
      posts: [
        { _id: "p1", platformPostId: "ig1", content: "Хук", publishedAt: "2026-12-01T00:00:00Z", platformAnalytics: [{ platform: "instagram", platformPostUrl: R1, analytics: { views: 10, reach: 8, saves: 2 } }] },
        { _id: "p2", content: "tt", platformAnalytics: [{ platform: "tiktok", platformPostUrl: "https://tiktok.com/x" }] },
        { _id: "p3", platform: "instagram", platformPostUrl: "https://evil.example/reel/1", analytics: { views: 5 } },
      ],
    });
    expect(parsed.map((p) => p.mediaId)).toEqual(["ig1", "p3"]);
    expect(parsed[0]).toMatchObject({ permalink: R1, views: 10, reach: 8, saved: 2 });
    expect(parsed[1]!.permalink).toBeNull();
  });

  it("сторис не попадают в разбор: ни по типу, ни по ссылке; фото и карусели тоже", () => {
    const parsed = parseAnalyticsPosts({
      posts: [
        { _id: "r1", mediaType: "video", platformAnalytics: [{ platform: "instagram", platformPostUrl: R1, mediaProductType: "REELS", analytics: { views: 100 } }] },
        { _id: "s1", platformAnalytics: [{ platform: "instagram", platformPostUrl: "https://www.instagram.com/stories/alex/123/", analytics: { views: 50 } }] },
        { _id: "s2", mediaType: "story", platformAnalytics: [{ platform: "instagram", analytics: { views: 40 } }] },
        { _id: "s3", platformAnalytics: [{ platform: "instagram", mediaProductType: "STORY", analytics: { views: 30 } }] },
        { _id: "f1", mediaType: "image", platformAnalytics: [{ platform: "instagram", platformPostUrl: "https://www.instagram.com/p/IMG1/" }] },
        { _id: "u1", platformAnalytics: [{ platform: "instagram", platformPostUrl: R2, analytics: { views: 7 } }] },
      ],
    });
    expect(parsed.map((p) => p.mediaId)).toEqual(["r1", "u1"]);
  });

  it("рилс без подписи не ломает разбор: в данных - пометка, что подписи нет", () => {
    const { input } = buildAnalysisInput({ username: "a", followers: null, reels: [{ ...reels[0]!, caption: "" }] });
    expect(input).toContain("подпись: нет");
    expect(input).toContain("подписчиков: нет данных".replace("подписчиков", "Подписчиков"));
  });

  it("передаёт модели ссылку каждого рилса с метриками и ссылку профиля", () => {
    const { input, allowed } = buildAnalysisInput({ username: "alex.sergeev_live", followers: 389, reels });
    expect(input).toContain("https://www.instagram.com/alex.sergeev_live/");
    expect(input).toContain("просмотры 278000");
    expect(input).toContain("ссылка " + R1);
    expect(allowed).toEqual(["https://www.instagram.com/alex.sergeev_live/", R2, R1]);
  });

  it("оставляет только ссылки из набора, выдуманные вырезает вместе со скобками", () => {
    const text = "Мем набрал 278 тыс. (" + R1 + "). Ещё (https://www.instagram.com/reel/FAKE999/) и https://evil.example/x, итог.";
    const f = filterProfileUrls(text, [R1]);
    expect(f.text).toContain("(" + R1 + ")");
    expect(f.text).not.toContain("FAKE999");
    expect(f.text).not.toContain("evil.example");
    expect(f.text).not.toContain("()");
    expect(f.removed).toBe(2);
    expect(f.cited).toBe(1);
  });

  it("приводит ссылку к той, что передали (без www и с query)", () => {
    const f = filterProfileUrls("см. https://instagram.com/reel/AAA111?igsh=1", [R1]);
    expect(f.text).toBe("см. " + R1);
  });

  it("режет текст до 10 000 по границе и не рвёт ссылку", () => {
    const long = ("Вывод про рилс (" + R1 + ").\n").repeat(400);
    const c = clampProfile(long);
    expect(c.length).toBeLessThanOrEqual(BRAND_PROFILE_MAX);
    expect(c.endsWith(")") || c.endsWith(".")).toBe(true);
    const f = finalizeBrandProfile("Тон — сухая ирония (" + R1 + ")", [R1]);
    expect(f.text).not.toContain("—");
  });

  it("делит текст на куски и кликабельные ссылки", () => {
    const parts = linkifyProfile("Заходит мем (" + R1 + ").");
    expect(parts).toEqual([
      { type: "text", value: "Заходит мем (" },
      { type: "link", value: R1, href: R1 },
      { type: "text", value: ")." },
    ]);
  });

  it("проверяет длину текста, который человек сохраняет", () => {
    expect(validateBrandProfile("a".repeat(BRAND_PROFILE_MAX)).ok).toBe(true);
    expect(validateBrandProfile("a".repeat(BRAND_PROFILE_MAX + 1))).toEqual({ ok: false, error: "too_long" });
  });

  it("раз в сутки: после удачного разбора - cooldown, идущий - busy, зависший - можно", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    expect(analysisGate({ status: "completed", started_at: null, analyzed_at: "2026-12-14T01:00:00Z" }, now)).toMatchObject({ ok: false, reason: "cooldown" });
    expect(analysisGate({ status: "completed", started_at: null, analyzed_at: "2026-12-13T01:00:00Z" }, now)).toEqual({ ok: true });
    expect(analysisGate({ status: "running", started_at: "2026-12-14T11:55:00Z", analyzed_at: null }, now)).toMatchObject({ ok: false, reason: "busy" });
    expect(analysisGate({ status: "running", started_at: "2026-12-14T10:00:00Z", analyzed_at: null }, now)).toEqual({ ok: true });
    expect(analysisGate({ status: "failed", started_at: "2026-12-14T11:00:00Z", analyzed_at: null }, now)).toEqual({ ok: true });
  });
});

type Write = { table: string; op: string; payload: unknown };
function fakeAdmin(writes: Write[]) {
  const chain = (table: string, op: string, payload: unknown) => {
    writes.push({ table, op, payload });
    const c = { eq: () => c, select: () => Promise.resolve({ data: [{}], error: null }), then: (r: (v: unknown) => void) => r({ error: null }) };
    return c;
  };
  return {
    from: (table: string) => ({
      update: (p: unknown) => chain(table, "update", p),
      upsert: (p: unknown) => Promise.resolve((writes.push({ table, op: "upsert", payload: p }), { error: null })),
    }),
  } as unknown as AnalysisDeps["admin"];
}

describe("account-analysis: разбор с моком модели (без реальных вызовов)", () => {
  const prevKey = process.env["OKI_XAI_API_KEY"];
  const bodies: Array<Record<string, unknown>> = [];
  beforeEach(() => {
    process.env["OKI_XAI_API_KEY"] = "test-only-not-a-key";
    bodies.length = 0;
  });
  afterEach(() => {
    process.env["OKI_XAI_API_KEY"] = prevKey ?? "";
    __setXaiTestDeps({ transport: null, paidCheck: null });
  });

  it("сохраняет профиль со ссылками рядом с выводами и вырезает выдуманные", async () => {
    const answer =
      "1. Кто автор и ниша\nАвтор - мемы про отношения (https://www.instagram.com/alex.sergeev_live/).\n" +
      "3. Форматы\nМем про свидание набрал 278 тыс. просмотров (" + R1 + "), монолог - 180 (" + R2 + ").\n" +
      "Ещё один хит (https://www.instagram.com/reel/HALLUCINATED/).\n" + "Подробно. ".repeat(40);
    __setXaiTestDeps({
      paidCheck: async () => true,
      transport: async ({ body }) => {
        bodies.push(body);
        return { status: 200, json: { choices: [{ message: { content: answer } }] } };
      },
    });
    const writes: Write[] = [];
    const deps: AnalysisDeps = {
      admin: fakeAdmin(writes),
      access: async () => "ok",
      fetchReels: async () => ({ state: "ok", reels, followers: 389 }),
      callModel: realCallModel,
      now: () => new Date("2026-12-14T00:00:00Z"),
    };
    const status = await runAnalysisJob("u1", { id: "acc1", username: "alex.sergeev_live" }, deps);
    expect(status).toBe("completed");
    expect(bodies[0]!["model"]).toBe("grok-4.7");
    const input = JSON.stringify(bodies[0]!["messages"]);
    expect(input).toContain(R1);
    const done = writes.find((w) => w.op === "update" && (w.payload as { status?: string }).status === "completed")!.payload as {
      brand_profile: string; stats: { removedUrls: number; citedUrls: number };
    };
    expect(done.brand_profile).toContain("278 тыс. просмотров (" + R1 + ")");
    expect(done.brand_profile).toContain("(https://www.instagram.com/alex.sergeev_live/)");
    expect(done.brand_profile).not.toContain("HALLUCINATED");
    expect(done.brand_profile.length).toBeLessThanOrEqual(BRAND_PROFILE_MAX);
    expect(done.stats.removedUrls).toBe(1);
    expect(done.stats.citedUrls).toBe(3);
    expect(writes.some((w) => w.table === "account_reels" && w.op === "upsert")).toBe(true);
  });

  it("если модели нет на сервере ИИ - берёт модель по умолчанию", async () => {
    __setXaiTestDeps({
      paidCheck: async () => true,
      transport: async ({ body }) => {
        bodies.push(body);
        if (body["model"] === "grok-4.7") return { status: 404, json: {} };
        return { status: 200, json: { choices: [{ message: { content: "ok" } }] } };
      },
    });
    const res = await realCallModel({ userId: "u1", instructions: "i", input: "x" });
    expect(res.model).not.toBe("grok-4.7");
    expect(bodies.length).toBe(2);
  });

  it("без подписки модель не вызывается", async () => {
    __setXaiTestDeps({ paidCheck: async () => false, transport: async () => { throw new Error("must not call"); } });
    await expect(realCallModel({ userId: "u1", instructions: "i", input: "x" })).rejects.toThrow();
    expect(XaiHttpError).toBeDefined();
  });

  it("без рилсов - failed без вызова модели", async () => {
    const writes: Write[] = [];
    let called = false;
    const status = await runAnalysisJob("u1", { id: "acc1", username: null }, {
      admin: fakeAdmin(writes),
      access: async () => "ok",
      fetchReels: async () => ({ state: "not_connected" }),
      callModel: async () => { called = true; return { text: "", model: "x" }; },
      now: () => new Date(),
    });
    expect(status).toBe("failed");
    expect(called).toBe(false);
    expect(writes.some((w) => (w.payload as { error?: string }).error === "reels_not_connected")).toBe(true);
  });
});
