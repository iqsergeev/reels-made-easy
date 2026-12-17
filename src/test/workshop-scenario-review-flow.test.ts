import { afterEach, describe, expect, it, vi } from "vitest";
import { makeScenarioDrafts } from "@/lib/scenario-samples.functions";
import { addWorkshopDrafts, buildWorkshopDrafts } from "@/lib/workshop-drafts.functions";

const mocks = vi.hoisted(() => ({ from: vi.fn(), model: vi.fn(), memory: vi.fn(), author: vi.fn(), queue: vi.fn() }));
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
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
vi.mock("@/lib/ai-gateway.server", () => ({ generateResponse: mocks.model }));
vi.mock("@/lib/unpack.server", () => ({
  requireUnpack: async () => null, loadUnpackProfile: mocks.memory,
  loadRecentHooks: vi.fn(), hooksForPrompt: (items: string[]) => items,
}));
vi.mock("@/lib/author-unpack.server", () => ({ loadConfirmedAuthorProfile: mocks.author }));
vi.mock("@/lib/reel-batches.functions", () => ({ queueRegularReelBatch: mocks.queue }));
vi.mock("@/lib/stale-batches.server", () => ({ failStaleBatches: async () => null }));

const owner = "demo-owner";
const id = "11111111-1111-4111-8111-111111111111";
const syntheticClip = { path: owner + "/a.mp4", name: "a.mp4", size: 15, contentType: "video/mp4" };
const manual = {
  accountId: null, manualScenario: true, niche: "blog" as const, lang: "ru" as const,
  product: "Курс керамики", audience: "Новички", about: "Старый профиль XYZ",
  notes: ["Старая память ABC"],
};
const paragraphs = [
  "Представь: новичок решил лепить дома, но на кухне остался только угол стола. Он пробует начать с небольшой дощечки и простой глины.",
  "Вместо того чтобы освободить всю кухню, он аккуратно переложил пакет на полку.",
  "Когда дверь шкафчика закрылась, на рабочем месте стало видно кое-что важное...",
];
const caption = "ПРЕДСТАВЬ: НА КУХНЕ МОЖНО НАЙТИ УГОЛОК ДЛЯ ЛЕПКИ.\n\n" + ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"].map((n) => n + " " +
  "Выбери маленькую доску. Подготовь поверхность и проверь, где удобно держать глину. Обсуди с собой, что проще повторить завтра: замесить кусок или открыть пакет. ".repeat(2).trim()
).join("\n\n");
const goodReply = () => ({ output_text: JSON.stringify({ paragraphs, caption }) });

type Any = Record<string, unknown>;

function setup(count = 5) {
  let row: Any | null = null;
  const changes: Any[] = [];
  const samples = Array.from({ length: count }, (_, i) => ({
    reel_code: "fake" + i, paragraphs: ["Ласточка рисует силуэт.", "Река спряталась под мостом.", "Луговой мотылёк сел на стебель."],
    caption: "Колос и воротник, непохожие детали.".repeat(15), tags: [], status: "active",
  }));
  mocks.from.mockImplementation((table: string) => {
    let filters: ((record: Any) => boolean)[] = [];
    let pending: Any | null = null;
    const matches = (item: Any) => filters.every((test) => test(item));
    const read = () => {
      if (table === "scenario_samples") return { data: samples.filter(matches), error: null };
      if (table === "profiles") return { data: { subscription_status: "active", subscription_expires_at: "2099-01-01T00:00:00Z" }, error: null };
      if (table === "reel_batches") return { data: [{ id: "batch-1", status: "queued" }], error: null };
      if (table !== "workshop_drafts") throw new Error("Unexpected table " + table);
      const selected = row && matches(row);
      if (row && pending && selected) { row = { ...row, ...pending }; changes.push(pending); }
      return { data: selected && row ? [row] : [], count: row ? 1 : 0, error: null };
    };
    const chain = {
      select: () => chain, order: () => chain, limit: () => chain, or: () => chain,
      eq: (k: string, v: unknown) => { filters = [...filters, (r) => r[k] === v]; return chain; },
      neq: (k: string, v: unknown) => { filters = [...filters, (r) => r[k] !== v]; return chain; },
      in: (k: string, list: unknown[]) => { filters = [...filters, (r) => list.includes(r[k])]; return chain; },
      maybeSingle: async () => read(),
      insert: async (records: Any[]) => {
        changes.push(...records);
        row = { id, status: "draft", reel_style: "simple", ...records[0] };
        return { error: null };
      },
      update: (patch: Any) => { pending = patch; return chain; },
      then: (resolve: (value: ReturnType<typeof read>) => unknown) => resolve(read()),
    };
    return chain;
  });
  mocks.queue.mockResolvedValue({ ok: true, id: "batch-1" });
  return { changes, current: () => row };
}
const call = (fn: unknown, data: unknown) => (
  fn as (input: { data: unknown; context: { userId: string; supabase: unknown } }) => Promise<unknown>
)({ data, context: { userId: owner, supabase: { from: mocks.from } } });

afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); });

describe("Workshop scenario review, actual functions and synthetic provider", () => {
  it("coalesces the same scenario request and returns its committed draft without a model retry", async () => {
    const store = setup();
    mocks.model.mockResolvedValue(goodReply());
    const args = {
      requestId: "33333333-3333-4333-8333-333333333333", items: [syntheticClip], brief: manual,
    };
    const [first, duplicate] = await Promise.all([call(makeScenarioDrafts, args), call(makeScenarioDrafts, args)]);
    expect(first).toMatchObject({ ok: true, createdIds: [expect.any(String)] });
    expect(duplicate).toEqual(first);
    expect(await call(makeScenarioDrafts, args)).toEqual(first);
    expect(store.changes).toHaveLength(1);
    expect(mocks.model).toHaveBeenCalledTimes(1);
    expect(mocks.queue).not.toHaveBeenCalled();
  });

  it("deduplicates a simple guided caption request and never turns it into an automatic render", async () => {
    const store = setup();
    mocks.model.mockResolvedValue({ output_text: JSON.stringify({
      items: [{ caption: "Начни с глины и простой доски.", codeWord: "СЛОВО", reward: "лишний оффер" }],
    }) });
    const args = {
      requestId: "44444444-4444-4444-8444-444444444444",
      items: [{ ...syntheticClip, hookText: "Зачем новичку небольшая доска?" }],
      captionBrief: manual, buildRequested: true,
    };
    const first = await call(addWorkshopDrafts, args);
    expect(first).toMatchObject({ ok: true, createdIds: [expect.any(String)], drafts: [
      { caption: "Начни с глины и простой доски.", codeWord: "", reward: "", buildRequested: false },
    ] });
    expect(await call(addWorkshopDrafts, args)).toEqual(first);
    expect(mocks.model).toHaveBeenCalledTimes(1);
    expect(mocks.model.mock.calls[0]?.[0].input).not.toMatch(/Старый профиль|Старая память/);
    expect(mocks.memory).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled();
    expect(store.changes).toHaveLength(1);
    expect(store.current()).not.toHaveProperty("build_requested_at");
  });

  it("rejects missing explicit topic/audience before reading Memory or calling any provider", async () => {
    const store = setup();
    expect(await call(makeScenarioDrafts, { items: [syntheticClip], brief: { ...manual, audience: " " } }))
      .toEqual({ ok: false, error: "Укажи тему или продукт и для кого он, чтобы написать сценарии." });
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.model).not.toHaveBeenCalled();
    expect(mocks.memory).not.toHaveBeenCalled();
    expect(store.changes).toEqual([]);
  });

  it("does not retry a terminal provider error, create a draft or start a render", async () => {
    const store = setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.model.mockRejectedValue(Object.assign(new Error("test upstream private detail"), { status: 402 }));
    expect(await call(makeScenarioDrafts, { items: [syntheticClip, { ...syntheticClip, path: owner + "/b.mp4" }], brief: manual, allowUnbound: true }))
      .toEqual({ ok: false, error: "Генерация сценариев временно недоступна. Подложки не отправлены на сборку." });
    expect(mocks.model).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledExactlyOnceWith("[workshop-scenario] generation failed", "provider_unavailable");
    expect(mocks.memory).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled();
    expect(store.changes).toEqual([]);
  });

  it("distinguishes unavailable examples from a model error", async () => {
    setup(0);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await call(makeScenarioDrafts, { items: [syntheticClip], brief: manual }))
      .toEqual({ ok: false, error: "Сценарные образцы сейчас недоступны. Можно собрать ролик в режиме «Простой»." });
    expect(mocks.model).not.toHaveBeenCalled();
  });

  it("writes a draft with both texts and only queues the exact explicit review snapshot", async () => {
    const store = setup();
    mocks.model.mockResolvedValue(goodReply());
    const result = await call(makeScenarioDrafts, { items: [syntheticClip], brief: manual, buildRequested: true });
    const id = String(store.current()!["id"]);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(result).toMatchObject({
      ok: true,
      createdIds: [id],
      drafts: [
        { id, hookText: paragraphs.join("\n\n"), caption: caption.trim(), buildRequested: false },
      ],
    });
    expect(mocks.model).toHaveBeenCalledTimes(1);
    const storyPrompt = mocks.model.mock.calls[0]?.[0].input;
    expect(storyPrompt).toContain("Курс керамики");
    expect(storyPrompt).toContain("Новички");
    for (const forbidden of ["Старый профиль XYZ", "Старая память ABC"]) expect(storyPrompt).not.toContain(forbidden);
    expect(mocks.memory).not.toHaveBeenCalled();
    expect(mocks.author).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled();
    expect(store.current()).not.toHaveProperty("build_requested_at");
    expect(await call(buildWorkshopDrafts, { ids: [id], niche: null, lang: "ru" })).toMatchObject({ ok: false });
    expect(mocks.queue).not.toHaveBeenCalled();

    const edited = { hookText: [paragraphs[0], "Своё действие — движение.", paragraphs[2]].join("\n\n"),
      caption: "Подпись с моей правкой — точная.\n\nВторая строка." };
    expect(await call(buildWorkshopDrafts, { ids: [id], niche: null, lang: "ru", approvedScenarios: { [id]: edited } }))
      .toMatchObject({ ok: true, built: 1 });
    expect(store.changes).toContainEqual(expect.objectContaining({ status: "building", hook_text: edited.hookText, caption: edited.caption }));
    expect(mocks.queue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      style: "scenario", reviewedWorkshopScenario: true,
      assets: [expect.objectContaining({ hookText: edited.hookText, scenarioCaption: edited.caption })],
    }));
    expect(mocks.model).toHaveBeenCalledTimes(1);
  });
});
