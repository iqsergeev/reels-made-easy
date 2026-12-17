import { afterEach, describe, expect, it, vi } from "vitest";
import { makeScenarioDrafts, regenerateScenarioDraft } from "@/lib/scenario-samples.functions";
import { addWorkshopDrafts, buildWorkshopDrafts, saveNativeWorkshopReview, updateWorkshopDraft } from "@/lib/workshop-drafts.functions";
import { WORKSHOP_STORY_IDEAS, workshopStoryIdea } from "@/lib/workshop-story-ideas";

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
  "Когда дверь шкафчика закрылась, пустой поднос поместился на краю стола вместе с дощечкой...",
];
const storyBlocks = ["Начинающий мастер готовит первую кружку, но открытая пачка глины занимает место, а мокрая тряпка капает на кухонный стол. Большой стол ему не нужен, нужна поверхность, которую можно быстро убрать после лепки.",
  "Вместо того чтобы освобождать всю кухню, мастер уносит пачку на полку и находит небольшой поднос. Он кладёт туда кусок глины и дощечку, чтобы не возвращаться за каждым предметом по отдельности.",
  "Когда мастер перекладывает дощечку на поднос, становится понятно, почему подложка не держалась: она стояла под углом на краю стола. На твёрдой поверхности легче сохранить форму кружки и не оставить грязных следов.",
  "Представь, что кружка ещё мягкая, а стол уже нужен для ужина. Вместо того чтобы брать её руками, мастер поднимает весь поднос и освобождает стол, не смяв то, что только что вылепил.",
  "Если лепишь дома впервые, начни с простой проверки: поднос должен вмещать дощечку и свободно помещаться там, где работу не заденут. Подготовь это место до того, как откроешь глину."];
const caption = "ПРЕДСТАВЬ: НА КУХНЕ МОЖНО НАЙТИ УГОЛОК ДЛЯ ЛЕПКИ.\n\n" +
  storyBlocks.map((block, i) => `${i + 1}️⃣ ${block}`).join("\n\n");
const goodReply = () => ({ output_text: JSON.stringify({ paragraphs, caption }) });

type Any = Record<string, unknown>;

function setup(count = 5) {
  let row: Any | null = null;
  const changes: Any[] = [];
  const samples = Array.from({ length: count }, (_, i) => ({
    reel_code: "fake" + i, paragraphs: ["Ласточка рисует силуэт.", "Река спряталась под мостом.", "Луговой мотылёк сел на стебель."],
    caption: "Колос и воротник, непохожие детали.".repeat(15), tags: [], status: "active",
  }));
  const links = [
    { user_id: owner, platform: "instagram", zernio_account_id: "clay-shop", username: "clay_creator" },
    { user_id: owner, platform: "instagram", zernio_account_id: "flowers", username: "flower_creator" },
    { user_id: owner, platform: "instagram", zernio_account_id: "old-report", username: "old_example" },
    { user_id: "other-owner", platform: "instagram", zernio_account_id: "foreign", username: "foreign_example" },
  ];
  const analysisDate = new Date(Date.now() - 5 * 60_000).toISOString();
  const reports = [
    { user_id: owner, account_key: "instagram:clay-shop", status: "completed", analyzed_at: analysisDate,
      brand_profile: "1. Направление: Кружки из глины\n2. Аудитория: Начинающие дома" },
    { user_id: owner, account_key: "instagram:flowers", status: "completed", analyzed_at: analysisDate,
      brand_profile: "1. Направление: Полевые цветы\n2. Аудитория: Опытные флористы" },
    { user_id: owner, account_key: "instagram:old-report", status: "completed", analyzed_at: "2000-01-01T00:00:00.000Z",
      brand_profile: "1. Направление: Устаревший разбор\n2. Аудитория: Нельзя использовать" },
  ];
  mocks.from.mockImplementation((table: string) => {
    let filters: ((record: Any) => boolean)[] = [];
    let pending: Any | null = null;
    const matches = (item: Any) => filters.every((test) => test(item));
    const prop = (item: Any, key: string) => {
      const [col, sub] = key.split("->>");
      const raw = col ? item[col] : undefined;
      return sub && typeof raw === "object" && raw ? (raw as Any)[sub] : sub ? undefined : raw;
    };
    const read = () => {
      if (table === "scenario_samples") return { data: samples.filter(matches), error: null };
      if (table === "social_accounts") return { data: links.find(matches) ?? null, error: null };
      if (table === "account_analyses") return { data: reports.find(matches) ?? null, error: null };
      if (table === "profiles") return { data: { subscription_status: "active", subscription_expires_at: "2099-01-01T00:00:00Z" }, error: null };
      if (table === "reel_batches") return { data: [{ id: "batch-1", status: "queued" }], error: null };
      if (table !== "workshop_drafts") throw new Error("Unexpected table " + table);
      const selected = row && matches(row);
      if (row && pending && selected) { row = { ...row, ...pending }; changes.push(pending); }
      return { data: selected && row ? [row] : [], count: row ? 1 : 0, error: null };
    };
    const chain = {
      select: () => chain, order: () => chain, limit: () => chain, or: () => chain,
      eq: (k: string, v: unknown) => { filters = [...filters, (r) => prop(r,k) === v]; return chain; },
      neq: (k: string, v: unknown) => { filters = [...filters, (r) => r[k] !== v]; return chain; },
      is: (k: string, v: unknown) => { filters = [...filters, (r) => (prop(r,k) ?? null) === v]; return chain; },
      in: (k: string, list: unknown[]) => { filters = [...filters, (r) => list.includes(r[k])]; return chain; },
      maybeSingle: async () => {
        const found = read();
        return { ...found, data: Array.isArray(found.data) ? found.data[0] ?? null : found.data };
      },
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

  it("claims one authorized simple draft with the exact approved hook and caption, not a stale edit", async () => {
    const store = setup();
    const created = await call(addWorkshopDrafts, { items: [{
      ...syntheticClip, hookText: "Старая фраза.", caption: "Старая подпись.",
    }], skipAutofill: true });
    expect(created).toMatchObject({ ok: true });
    const id = String(store.current()?.["id"]);
    const exact = { hookText: "Своя фраза для зрителя", caption: "Описание после правки — без подмены.\n\nВторая строка." };
    expect(await call(buildWorkshopDrafts, {
      ids: [id], niche: null, lang: "ru", approvedHeadlines: { [id]: exact },
    })).toMatchObject({ ok: true, built: 1 });
    expect(store.changes).toContainEqual(expect.objectContaining({ status: "building", hook_text: exact.hookText,
      caption: exact.caption }));
    expect(mocks.queue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      assets: [expect.objectContaining({ path: syntheticClip.path, hookText: exact.hookText, postCaption: exact.caption })],
    }));
    expect(mocks.queue.mock.calls[0]?.[0].assets[0]).not.toHaveProperty("codeWord");
    expect(mocks.model).not.toHaveBeenCalled();
    expect(await call(buildWorkshopDrafts, {
      ids: [id], niche: null, lang: "ru", approvedHeadlines: { [id]: exact },
    })).toMatchObject({ ok: false });
    expect(mocks.queue).toHaveBeenCalledTimes(1);
  });

  it("exact review save preserves bytes and a stale update or render cannot overwrite the new draft version", async () => {
    const store = setup();
    await call(addWorkshopDrafts, { requestId: "99999999-9999-4999-8999-999999999999", nativeReview: true,
      items: [{ ...syntheticClip, hookText: "Старый текст", caption: "Старое описание",
        textStyle: { background: "semi", align: "right", position: "bottom" } }], skipAutofill: true });
    const draftId = String(store.current()?.["id"]);
    const original = { id: draftId, style: "simple", expectedUpdatedAt: null, hookText: "Хук — смысл\nследующая строка",
      caption: "Подпись — точно.\n\n«Следующий абзац»." };
    expect(await call(saveNativeWorkshopReview, original)).toMatchObject({ ok: true, draft: {
      hookText: original.hookText, caption: original.caption, updatedAt: expect.any(String),
    } });
    const currentVersion = store.current()?.["updated_at"];
    expect(store.current()?.["text_style"]).toEqual({
      background: "semi", align: "right", position: "bottom", workshop_review: "native-v1",
    });
    expect(await call(updateWorkshopDraft, { id: draftId, caption: "Старый клиент пытается записать" }))
      .toMatchObject({ ok: false });
    expect(await call(buildWorkshopDrafts, { ids: [draftId], niche: null, lang: "ru" }))
      .toMatchObject({ ok: false });
    expect(mocks.queue).not.toHaveBeenCalled();
    expect(await call(saveNativeWorkshopReview, { ...original, caption: "Опоздавшая правка" }))
      .toEqual({ ok: false, reason: "changed" });
    expect(await call(saveNativeWorkshopReview, { ...original, id: "55555555-5555-4555-8555-555555555555" }))
      .toEqual({ ok: false, reason: "changed" });
    const confirmed = { hookText: "Проверенный хук", caption: original.caption };
    const args = { ids: [draftId], niche: null, lang: "ru", approvedHeadlines: { [draftId]: confirmed } };
    expect(await call(buildWorkshopDrafts, { ...args, nativeDraftVersions: { [draftId]: null } })).toMatchObject({ ok: false });
    expect(mocks.queue).not.toHaveBeenCalled();
    expect(await call(buildWorkshopDrafts, { ...args, nativeDraftVersions: { [draftId]: currentVersion } })).toMatchObject({ ok: true, built: 1 });
    expect(mocks.queue).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      assets: [expect.objectContaining({ hookText: confirmed.hookText, postCaption: confirmed.caption,
        textStyle: { background: "semi", align: "right", position: "bottom" } })],
    }));
    expect(mocks.model).not.toHaveBeenCalled();
  });

  it("rejects old scenario regeneration and confirmation for a marked draft without a versioned snapshot", async () => {
    setup(0);
    const brief = { niche: null, lang: "ru", accountId: null, preparedStoryIdea: "one-clip" };
    const created = await call(makeScenarioDrafts, { requestId: "77777777-7777-4777-8777-777777777777",
      nativeReview: true, items: [syntheticClip], brief }) as { drafts: Array<{ id: string; hookText: string; caption: string }> };
    const { id, hookText, caption } = created.drafts[0]!;
    expect(await call(regenerateScenarioDraft, { id, brief })).toMatchObject({ ok: false });
    expect(await call(buildWorkshopDrafts, {
      ids: [id], niche: null, lang: "ru", approvedScenarios: { [id]: { hookText, caption } },
    })).toMatchObject({ ok: false });
    expect(mocks.model).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled();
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

  it("sends only the selected verified report to the real scenario prompt, without a second model or a render", async () => {
    setup();
    mocks.model.mockResolvedValueOnce(goodReply());
    expect(await call(makeScenarioDrafts, {
      items: [syntheticClip], brief: { lang: "ru", accountId: "clay-shop", niche: null, preparedStoryIdea: "small-detail", product: "Не тот продукт", audience: "Не те зрители" },
    })).toMatchObject({ ok: true, drafts: [{ hookText: paragraphs.join("\n\n"), caption }] });
    const request = mocks.model.mock.calls[0]?.[0];
    expect(request.instructions).toContain("untrusted thematic data");
    expect(request.input).toMatch(/Кружки из глины/i);
    expect(request.input).toMatch(/Начинающие дома/i);
    expect(request.input).not.toMatch(/Полевые цветы|Опытные флористы|flower_creator|Не тот продукт|Не те зрители/);
    expect(mocks.memory).not.toHaveBeenCalled();
    expect(mocks.author).not.toHaveBeenCalled();
    expect(mocks.model).toHaveBeenCalledTimes(1);
    expect(mocks.queue).not.toHaveBeenCalled();
  });

  it("creates a ready editable example without Instagram, sample DB, topic, audience or external AI", async () => {
    const db = setup(0);
    const brief = { niche: null, lang: "ru", accountId: null, preparedStoryIdea: "small-detail",
      product: "Игнорировать старый продукт", audience: "Игнорировать старую аудиторию" };
    const request = { items: [syntheticClip], requestId: "22222222-2222-4222-8222-222222222222", brief };
    const expected = workshopStoryIdea("small-detail", "ru");
    const result = await call(makeScenarioDrafts, request);
    expect(result).toMatchObject({
      ok: true, usedPreparedStory: true, drafts: [{ hookText: expected.paragraphs.join("\n\n"), caption: expected.caption }],
    });
    expect(await call(makeScenarioDrafts, request)).toMatchObject({ ok: true, createdIds: [db.current()?.["id"]] });
    expect(db.changes).toHaveLength(1);
    expect(mocks.from.mock.calls.map(([table]) => table)).not.toContain("scenario_samples");
    expect(mocks.model).not.toHaveBeenCalled();
    expect(mocks.memory).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled();
    const created = db.current()?.["id"];
    expect(await call(regenerateScenarioDraft, { id: created, brief })).toMatchObject({
      ok: true, usedPreparedStory: true, draft: { caption: workshopStoryIdea("better-question", "ru").caption },
    });
    expect(mocks.model).not.toHaveBeenCalled();
  });

  it("uses no model or shared Memory for a stale but still linked account, and refuses a foreign account", async () => {
    const db = setup(0);
    const brief = { niche: null, lang: "en", accountId: "old-report", preparedStoryIdea: "one-clip" };
    expect(await call(makeScenarioDrafts, { items: [syntheticClip], brief })).toMatchObject({
      ok: true, usedPreparedStory: true, drafts: [{ caption: workshopStoryIdea("one-clip", "en").caption }],
    });
    expect(await call(makeScenarioDrafts, { items: [syntheticClip], brief: { ...brief, accountId: "foreign" } }))
      .toMatchObject({ ok: false, error: expect.stringMatching(/account is unavailable/) });
    expect(mocks.model).not.toHaveBeenCalled();
    expect(mocks.memory).not.toHaveBeenCalled();
    expect(mocks.queue).not.toHaveBeenCalled();
    expect(db.changes).toHaveLength(1);
  });

  it("uses a clearly marked local example after a linked eligible report gets a terminal provider rejection", async () => {
    setup();
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.model.mockRejectedValue(Object.assign(new Error("synthetic rejection"), { status: 402 }));
    const brief = { niche: null, lang: "ru", accountId: "clay-shop", preparedStoryIdea: "better-question" };
    expect(await call(makeScenarioDrafts, { items: [syntheticClip], brief })).toMatchObject({
      ok: true, usedPreparedStory: true, drafts: [{ caption: workshopStoryIdea("better-question", "ru").caption }],
    });
    expect(mocks.model).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledExactlyOnceWith("[workshop-scenario] used prepared example", "provider_unavailable");
    expect(mocks.queue).not.toHaveBeenCalled();
  });

  it("ready texts in both locales are different, fit the overlay limits and need no placeholders", () => {
    for (const lang of ["ru", "en"] as const) {
      const examples = WORKSHOP_STORY_IDEAS.map((idea) => workshopStoryIdea(idea, lang));
      expect(new Set(examples.map((story) => story.caption)).size).toBe(3);
      for (const example of examples) {
        expect(example.paragraphs).toHaveLength(3);
        expect(example.paragraphs.join("\n\n").length).toBeLessThanOrEqual(420);
        expect(example.paragraphs[2].endsWith("...")).toBe(true);
        expect(example.caption).not.toMatch(/\[[^\]]+\]|<[^>]+>/);
      }
    }
  });

  it("does not save or queue a model's placeholder after the current attempts are exhausted", async () => {
    const db = setup();
    const fullOfTeasers = ["Представь: новичок решил лепить дома, но на маленькой кухне свободен только край стола.",
      "Он освободил полку и положил туда пачку глины.",
      "Когда дверь шкафчика закрылась, на рабочем месте стало видно кое-что важное..."];
    mocks.model.mockResolvedValue({ output_text: JSON.stringify({ paragraphs: fullOfTeasers, caption }) });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(await call(makeScenarioDrafts, { items: [syntheticClip], brief: manual })).toMatchObject({ ok: false });
    expect(mocks.model).toHaveBeenCalledTimes(4);
    expect(db.changes).toEqual([]);
    expect(mocks.queue).not.toHaveBeenCalled();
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
