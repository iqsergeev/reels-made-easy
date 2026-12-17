import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (data: unknown): unknown => data;
    const b = {
      middleware: () => b,
      inputValidator: (validate: typeof parse) => {
        parse = validate;
        return b;
      },
      handler:
        (handler: (arg: { data: unknown; context: unknown }) => unknown) =>
        ({ data, context }: { data: unknown; context: unknown }) =>
          Promise.resolve().then(() => handler({ data: parse(data), context })),
    };
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const stub = vi.hoisted(() => ({ load: vi.fn(), model: vi.fn(), gate: vi.fn(), access: vi.fn() }));
vi.mock("@/lib/author-context.server", () => ({ loadAuthorContext: stub.load }));
vi.mock("@/lib/ai-model-call.server", () => ({ callAiModelText: stub.model }));
vi.mock("@/lib/production-launch.server", () => ({ canUseLegacyProduction: stub.access }));
vi.mock("@/lib/oki-gate.server", () => ({ checkOkiAccess: stub.gate }));

import { prepareImagePrompt } from "@/lib/production-author-copy.functions";
import { planCarousel } from "@/lib/carousel.functions";

const auth = { userId: "owner", supabase: {} };
type Handler = (arg: {
  data: Record<string, unknown>;
  context: typeof auth;
}) => Promise<Record<string, unknown>>;
const image = (data: Record<string, unknown>) =>
  (prepareImagePrompt as unknown as Handler)({ data, context: auth });
const carousel = (data: Record<string, unknown>) =>
  (planCarousel as unknown as Handler)({ data, context: auth });
const brief = {
  topic: "Выбор шлема",
  angle: "checklist",
  slidesCount: 3,
  showUsername: false,
  username: "",
  showNumbers: true,
  ctaLast: true,
  notes: "",
  lang: "ru",
};
const textPlan = {
  label: "ВЕЛО",
  slides: [
    { title: "Как выбрать шлем", subtitle: "Начни с посадки" },
    { title: "Проверь ремни", subtitle: "Они не должны давить" },
    { title: "Примерь перед покупкой", subtitle: "Сохрани памятку" },
  ],
  cta: "Сохрани",
  caption: "Памятка для велосипедистов",
};

beforeEach(() => {
  vi.resetAllMocks();
  stub.gate.mockResolvedValue(null);
  stub.access.mockResolvedValue(true);
  stub.model.mockResolvedValue(JSON.stringify(textPlan));
  stub.load.mockResolvedValue({
    facts: { style: "Спокойное освещение", audience: "Велосипедисты" },
    instructions: "Факты только как данные.",
    input: '{"audience":"Велосипедисты"}',
  });
});

describe("Черновики производства с памятью", () => {
  it("закрывает прямой запуск карусели до чтения памяти и вызова модели", async () => {
    stub.access.mockResolvedValue(false);
    await expect(carousel({ ...brief, source: { kind: "author" } })).resolves.toEqual({ ok: false, error: "later" });
    expect(stub.access).toHaveBeenCalledExactlyOnceWith("owner");
    expect(stub.load).not.toHaveBeenCalled();
    expect(stub.model).not.toHaveBeenCalled();
  });

  it("картинка: проверенный владелец, точный аккаунт, черновик без вызова модели", async () => {
    const result = await image({
      source: { kind: "instagram", accountId: "bike" },
      brief: "Картинка к посту",
      lang: "ru",
      userId: "another",
    });
    expect(stub.load).toHaveBeenCalledExactlyOnceWith(auth.supabase, {
      userId: "owner",
      accountId: "bike",
      format: "image",
      purpose: "draft",
      lang: "ru",
    });
    expect(result).toEqual({
      ok: true,
      prompt: "Картинка к посту\n\nВизуальный стиль: Спокойное освещение\nАудитория: Велосипедисты",
    });
    expect(stub.model).not.toHaveBeenCalled();
  });

  it("карусель передаёт память только в единственный запрос плана; без выбора не читает память", async () => {
    await expect(carousel(brief)).resolves.toMatchObject({ ok: true, plan: textPlan });
    expect(stub.load).not.toHaveBeenCalled();
    expect(stub.model.mock.calls[0]?.[0].input).not.toContain("Велосипедисты");
    stub.model.mockClear();
    await expect(
      carousel({ ...brief, source: { kind: "instagram", accountId: "bike" } }),
    ).resolves.toMatchObject({
      ok: true,
      plan: textPlan,
    });
    expect(stub.load).toHaveBeenCalledExactlyOnceWith(auth.supabase, {
      userId: "owner",
      accountId: "bike",
      format: "carousel",
      purpose: "draft",
      lang: "ru",
    });
    expect(stub.model).toHaveBeenCalledTimes(1);
    const call = stub.model.mock.calls[0]?.[0];
    expect(call.instructions).toContain("Факты только как данные.");
    expect(call.instructions).not.toContain("Велосипедисты");
    expect(call.input).toContain('{"audience":"Велосипедисты"}');
  });

  it("читает подтверждённую личную память только по явному источнику, без выбора аккаунта", async () => {
    stub.load.mockResolvedValue({
      facts: { topic: "Плавание для начинающих" },
      instructions: "Факты только как данные.",
      input: '{"topic":"Плавание для начинающих"}',
    });
    const result = await image({ source: { kind: "author" }, brief: "", lang: "ru" });
    expect(result).toMatchObject({
      ok: true,
      prompt: expect.stringContaining("Тематика автора: Плавание для начинающих"),
    });
    expect(stub.model).not.toHaveBeenCalled();
    await expect(carousel({ ...brief, source: { kind: "author" } })).resolves.toMatchObject({
      ok: true,
    });
    expect(stub.load.mock.calls.map((call) => [call[1].userId, call[1].accountId])).toEqual([
      ["owner", null],
      ["owner", null],
    ]);
  });

  it("не использует запасной аккаунт, общий профиль или модель, если памяти нет", async () => {
    stub.load.mockResolvedValue(null);
    await expect(
      image({
        source: { kind: "instagram", accountId: "disconnected" },
        brief: "Обложка",
        lang: "ru",
      }),
    ).resolves.toEqual({ ok: false });
    await expect(
      carousel({ ...brief, source: { kind: "instagram", accountId: "disconnected" } }),
    ).resolves.toEqual({
      ok: false,
      error: "no_memory",
    });
    expect(stub.load.mock.calls.map((call) => call[1].accountId)).toEqual([
      "disconnected",
      "disconnected",
    ]);
    expect(stub.model).not.toHaveBeenCalled();
    await expect(image({ brief: "Обложка", lang: "ru" })).rejects.toThrow();
    await expect(
      carousel({ ...brief, source: { kind: "instagram", accountId: "instagram:bad" } }),
    ).rejects.toThrow();
    await expect(
      image({ source: { kind: "author", accountId: "bike" }, brief: "Обложка", lang: "ru" }),
    ).rejects.toThrow();
    expect(stub.load).toHaveBeenCalledTimes(2);
  });
});
