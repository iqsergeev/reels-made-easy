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
  audienceVisible,
  normalizeNick,
  parseDemographics,
  parseFollowerSeries,
  type AnalysisReel,
} from "@/lib/account-analysis";
import { loadAnalysisView, realCallModel, runAnalysisJob, startAnalysis, startConnect, type AnalysisDeps } from "@/lib/account-analysis.server";
import { __setOpenAiTestDeps } from "@/lib/openai-client.server";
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
type Rows = Record<string, unknown[]>;
/** Мини-база для тестов: select/eq/order/limit/maybeSingle/update/upsert/rpc. */
function fakeDb(writes: Write[], rows: Rows = {}, rpcResult: unknown = "row-id") {
  const q = (table: string) => {
    const result = () => ({ data: rows[table] ?? [], error: null });
    const c: Record<string, unknown> = {};
    Object.assign(c, {
      select: () => c, eq: () => c, order: () => c, in: () => c,
      limit: () => Promise.resolve(result()),
      maybeSingle: () => Promise.resolve({ data: (rows[table] ?? [])[0] ?? null, error: null }),
      then: (r: (v: unknown) => void) => r(result()),
    });
    return c;
  };
  return {
    from: (table: string) => ({
      ...q(table),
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
    rpc: (name: string, args: unknown) => {
      writes.push({ table: name, op: "rpc", payload: args });
      return Promise.resolve({ data: rpcResult, error: null });
    },
  } as unknown as AnalysisDeps["admin"];
}

const DEMO = { demographics: { age: [{ dimension: "25-34", value: 48 }, { dimension: "35-44", value: 35 }], gender: [{ dimension: "F", value: 36 }, { dimension: "M", value: 38 }], city: [{ dimension: "Москва", value: 20 }] } };

function deps(over: Partial<AnalysisDeps> & { writes?: Write[]; rows?: Rows } = {}): AnalysisDeps {
  const writes = over.writes ?? [];
  return {
    admin: over.admin ?? fakeDb(writes, over.rows ?? {}),
    access: over.access ?? (async () => "ok"),
    isAdmin: over.isAdmin ?? (async () => false),
    ownKey: over.ownKey ?? (async () => "user-own-key"),
    workspace: over.workspace ?? (async () => ({ profileId: "prof1", accounts: [{ id: "acc1", username: "alex.sergeev_live", followers: 389 }] })),
    connectUrl: over.connectUrl ?? (async (_k, pid, back) => "https://auth.example/connect?pid=" + pid + "&back=" + encodeURIComponent(back)),
    fetchData: over.fetchData ?? (async () => ({ state: "ok", reels, followers: 389, audience: parseDemographics(DEMO), growth: [{ date: "2026-12-01", followers: 380 }, { date: "2026-12-10", followers: 389 }] })),
    bioSources: over.bioSources ?? (async () => ({ memory: null, onboarding: null })),
    callModel: over.callModel ?? realCallModel,
    now: over.now ?? (() => new Date("2026-12-14T00:00:00Z")),
  };
}

describe("account-analysis 1.458: аудитория, подписчики, ник", () => {
  it("разбирает демографию в доли и прячет аудиторию до 100 подписчиков", () => {
    const a = parseDemographics(DEMO)!;
    expect(a.age[0]).toEqual({ label: "25-34", share: 57.8 });
    expect(a.gender.map((g) => g.label)).toEqual(["Мужчины", "Женщины"]);
    expect(audienceVisible(389, a)).toBe(true);
    expect(audienceVisible(99, a)).toBe(false);
    expect(audienceVisible(500, null)).toBe(false);
    expect(parseDemographics({})).toBeNull();
  });
  it("подписчики по дням: из stats[accountId] и из accounts[].stats", () => {
    expect(parseFollowerSeries({ stats: { acc1: [{ date: "2026-12-02", followers: 5 }, { date: "2026-12-01", followers: 4 }] } }, "acc1")).toEqual([
      { date: "2026-12-01", followers: 4 }, { date: "2026-12-02", followers: 5 },
    ]);
    expect(parseFollowerSeries({ accounts: [{ _id: "acc1", stats: [{ date: "2026-12-01", followerCount: 7 }] }] }, "acc1")).toEqual([{ date: "2026-12-01", followers: 7 }]);
    expect(parseFollowerSeries(null, "acc1")).toEqual([]);
  });
  it("ник: без @, ссылки и регистра; мусор - null", () => {
    expect(normalizeNick("@Alex.Sergeev_live")).toBe("alex.sergeev_live");
    expect(normalizeNick("https://www.instagram.com/alex.sergeev_live/")).toBe("alex.sergeev_live");
    expect(normalizeNick("плохой ник")).toBeNull();
  });
  it("данные модели: описание, аудитория, рост подписчиков и время просмотра", () => {
    const { input } = buildAnalysisInput({ username: "a", followers: 389, reels: [{ ...reels[0]!, avgWatchMs: 4200 }], bio: "Пишу про отношения", audience: parseDemographics(DEMO), growth: [{ date: "2026-12-01", followers: 380 }, { date: "2026-12-10", followers: 389 }] });
    expect(input).toContain("Описание профиля: «Пишу про отношения»");
    expect(input).toContain("возраст: 25-34 57.8%");
    expect(input).toContain("(+9)");
    expect(input).toContain("ср. время просмотра 4.2 с");
  });
});

describe("account-analysis: подключение и доступ (моки, без реального Instagram)", () => {
  it("«Подключить»: ссылка входа своим ключом, возврат в раздел с ником", async () => {
    let usedKey = "";
    const res = await startConnect("u1", deps({ ownKey: async () => "user-own-key", connectUrl: async (k, pid, back) => { usedKey = k; return "https://auth.example/?p=" + pid + "&b=" + encodeURIComponent(back); } }), { username: "@Alex.Sergeev_live", origin: "https://xreels.fun" });
    expect(res.ok).toBe(true);
    expect(usedKey).toBe("user-own-key");
    if (res.ok) expect(decodeURIComponent(res.url)).toContain("https://xreels.fun/cabinet?section=analysis&aa=1&aa_nick=alex.sergeev_live");
  });
  it("без своего ключа - no_key (общий ключ сайта не используется, в том числе у владельца)", async () => {
    const d = deps({ ownKey: async () => null, isAdmin: async () => true });
    expect(await startConnect("u1", d, { username: "alex", origin: "https://xreels.fun" })).toEqual({ ok: false, error: "no_key" });
    const v = await loadAnalysisView(d.admin, "u1", d);
    expect(v.ok && v.keyState).toBe("no_key");
    expect(await startAnalysis("u1", d)).toEqual({ ok: false, error: "no_key" });
  });
  it("без подписки - замок: ни ключ, ни сервис не трогаются", async () => {
    let touched = false;
    const d = deps({ access: async () => "subscription", ownKey: async () => { touched = true; return "k"; } });
    const v = await loadAnalysisView(d.admin, "u1", d);
    expect(v.ok && v.access).toBe("subscription");
    expect(touched).toBe(false);
    expect(await startConnect("u1", d, { username: "alex", origin: "https://xreels.fun" })).toEqual({ ok: false, error: "subscription" });
    expect(await startAnalysis("u1", d)).toEqual({ ok: false, error: "subscription" });
  });
  it("после возврата: аккаунт находится по нику; чужой ник - mismatch", async () => {
    const writes: Write[] = [];
    const d = deps({ writes });
    const ok = await loadAnalysisView(d.admin, "u1", d, { username: "alex.sergeev_live", connectedAccountId: "acc1" });
    expect(ok.ok && ok.account?.id).toBe("acc1");
    expect(writes.some((w) => w.op === "upsert" && (w.payload as { status?: string }).status === "connected")).toBe(true);
    const bad = await loadAnalysisView(d.admin, "u1", d, { username: "other.nick", connectedAccountId: "acc1" });
    expect(bad.ok && bad.mismatch).toEqual({ connected: "alex.sergeev_live", wanted: "other.nick" });
    expect(bad.ok && bad.account).toBeNull();
  });
  it("описание: из «Базы знаний о тебе», если человек не вставил своё", async () => {
    const d = deps({ bioSources: async () => ({ memory: "Портрет из памяти", onboarding: "из анкеты" }) });
    const v = await loadAnalysisView(d.admin, "u1", d, { username: "alex.sergeev_live" });
    expect(v.ok && v.bio).toEqual({ source: "memory", text: "Портрет из памяти" });
  });
});

describe("account-analysis: разбор с моком модели (без реальных вызовов)", () => {
  const prevKey = process.env["OKI_XAI_API_KEY"];
  const bodies: Array<Record<string, unknown>> = [];
  beforeEach(() => {
    process.env["OKI_XAI_API_KEY"] = "test-only-not-a-key"; process.env["OPENAI_API_KEY"] = "test-only-not-a-key";
    bodies.length = 0;
  });
  afterEach(() => {
    process.env["OKI_XAI_API_KEY"] = prevKey ?? "";
    __setXaiTestDeps({ transport: null, paidCheck: null }); __setOpenAiTestDeps({ transport: null });
  });

  it("сохраняет профиль со ссылками рядом с выводами, аудиторией и ростом; выдуманные ссылки вырезает", async () => {
    const answer =
      "1. Кто автор и ниша\nАвтор - мемы про отношения (https://www.instagram.com/alex.sergeev_live/).\n" +
      "3. Форматы\nМем про свидание набрал 278 тыс. просмотров (" + R1 + "), монолог - 180 (" + R2 + ").\n" +
      "Ещё один хит (https://www.instagram.com/reel/HALLUCINATED/).\n" + "Подробно. ".repeat(40);
    __setXaiTestDeps({ paidCheck: async () => true });
    __setOpenAiTestDeps({ transport: async ({ body }) => { bodies.push(body); return { status: 200, json: { output_text: answer } }; } });
    const writes: Write[] = [];
    let keyUsed = "";
    const d = deps({ writes, fetchData: async (k) => { keyUsed = k; return { state: "ok", reels, followers: 389, audience: parseDemographics(DEMO), growth: [] }; } });
    const status = await runAnalysisJob("u1", { id: "acc1", username: "alex.sergeev_live" }, "user-own-key", d, "Шапка профиля");
    expect(status).toBe("completed");
    expect(keyUsed).toBe("user-own-key");
    expect(bodies[0]!["model"]).toBe("gpt-6.3-astra");
    const input = JSON.stringify(bodies[0]!["input"]);
    expect(input).toContain(R1);
    expect(input).toContain("Шапка профиля");
    const done = writes.find((w) => w.op === "update" && (w.payload as { status?: string }).status === "completed")!.payload as {
      brand_profile: string; stats: { removedUrls: number; citedUrls: number; audience: unknown; modelFallback: boolean };
    };
    expect(done.brand_profile).toContain("278 тыс. просмотров (" + R1 + ")");
    expect(done.brand_profile).toContain("(https://www.instagram.com/alex.sergeev_live/)");
    expect(done.brand_profile).not.toContain("HALLUCINATED");
    expect(done.brand_profile.length).toBeLessThanOrEqual(BRAND_PROFILE_MAX);
    expect(done.stats.removedUrls).toBe(1);
    expect(done.stats.citedUrls).toBe(3);
    expect(done.stats.audience).toBeTruthy();
    expect(done.stats.modelFallback).toBe(false);
    expect(writes.some((w) => w.table === "account_reels" && w.op === "upsert")).toBe(true);
  });

  it("если модели нет на сервере ИИ - берёт модель по умолчанию и это видно", async () => {
    __setXaiTestDeps({ paidCheck: async () => true });
    __setOpenAiTestDeps({ transport: async ({ body }) => {
      bodies.push(body);
      if (body["model"] === "gpt-6.3-astra") return { status: 404, json: {} };
      return { status: 200, json: { output_text: "ok" } };
    } });
    const res = await realCallModel({ userId: "u1", instructions: "i", input: "x" });
    expect(res.model).not.toBe("gpt-6.3-astra");
    expect(bodies.length).toBe(2);
  });

  it("без подписки модель не вызывается", async () => {
    __setXaiTestDeps({ paidCheck: async () => false });
    __setOpenAiTestDeps({ transport: async () => { throw new Error("must not call"); } });
    await expect(realCallModel({ userId: "u1", instructions: "i", input: "x" })).rejects.toThrow();
    expect(XaiHttpError).toBeDefined();
  });

  it("нет статистики - failed без вызова модели", async () => {
    const writes: Write[] = [];
    let called = false;
    const status = await runAnalysisJob("u1", { id: "acc1", username: null }, "k", deps({ writes, fetchData: async () => ({ state: "not_connected" }), callModel: async () => { called = true; return { text: "", model: "x" }; } }));
    expect(status).toBe("failed");
    expect(called).toBe(false);
    expect(writes.some((w) => (w.payload as { error?: string }).error === "reels_not_connected")).toBe(true);
  });
});

describe("account-analysis: уже подключённый в кабинете Instagram (без повторного подключения)", () => {
  const two = async () => ({
    profileId: "prof1",
    accounts: [
      { id: "accA", username: "second.account", followers: 10 },
      { id: "acc1", username: "alex.sergeev_live", followers: 389 },
    ],
  });
  it("Instagram подключён через «Аккаунты», разбора ещё не было - раздел сразу показывает аккаунт", async () => {
    const writes: Write[] = [];
    const d = deps({ writes, rows: { social_accounts: [{ platform: "instagram", zernio_account_id: "acc1", username: "alex.sergeev_live" }] } });
    const v = await loadAnalysisView(d.admin, "u1", d);
    expect(v.ok && v.account?.username).toBe("alex.sergeev_live");
    expect(writes.some((w) => w.op === "upsert" && (w.payload as { status?: string }).status === "connected")).toBe(true);
  });
  it("основной Instagram из profiles выбирается среди нескольких", async () => {
    const d = deps({ workspace: two, rows: { profiles: [{ zernio_account_id: "acc1", instagram_username: "alex.sergeev_live" }] } });
    const v = await loadAnalysisView(d.admin, "u1", d);
    expect(v.ok && v.account?.id).toBe("acc1");
  });
  it("совпадение по нику из кабинета, если id в кабинете устарел", async () => {
    const d = deps({ workspace: two, rows: { social_accounts: [{ platform: "instagram", zernio_account_id: "old-id", username: "@Alex.Sergeev_live" }] } });
    const v = await loadAnalysisView(d.admin, "u1", d);
    expect(v.ok && v.account?.id).toBe("acc1");
  });
  it("в профиле сервиса один Instagram, в кабинете записи нет - берём его", async () => {
    const d = deps({});
    const v = await loadAnalysisView(d.admin, "u1", d);
    expect(v.ok && v.account?.id).toBe("acc1");
  });
  it("Instagram не подключён - карточка «Подключи аккаунт» остаётся", async () => {
    const d = deps({ workspace: async () => ({ profileId: "prof1", accounts: [] }), rows: { social_accounts: [{ platform: "tiktok", zernio_account_id: "tt1", username: "avatar" }] } });
    const v = await loadAnalysisView(d.admin, "u1", d);
    expect(v.ok && v.account).toBeNull();
  });
  it("несколько Instagram и ни один не записан в кабинете - не угадываем", async () => {
    const d = deps({ workspace: two });
    const v = await loadAnalysisView(d.admin, "u1", d);
    expect(v.ok && v.account).toBeNull();
  });
  it("«Разобрать» без строки разбора запускается для подключённого Instagram", async () => {
    const writes: Write[] = [];
    const d = deps({ writes, rows: { social_accounts: [{ platform: "instagram", zernio_account_id: "acc1", username: "alex.sergeev_live" }] } });
    const r = await startAnalysis("u1", d, { wait: true });
    expect(r).toEqual({ ok: true, status: "queued" });
    const claim = writes.find((w) => w.op === "rpc");
    expect((claim?.payload as { p_key?: string }).p_key).toBe("instagram:acc1");
  });
  it("«Разобрать» без подключённого Instagram - no_account", async () => {
    const d = deps({ workspace: async () => ({ profileId: "prof1", accounts: [] }) });
    expect(await startAnalysis("u1", d)).toEqual({ ok: false, error: "no_account" });
  });
});
