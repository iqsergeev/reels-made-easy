import { describe, expect, it, vi } from "vitest";
import { buildAuthorContext, type AuthorContextInput } from "@/lib/author-context";
import { loadAuthorContext } from "@/lib/author-context.server";
import { buildMemoryPortrait } from "@/lib/memory-portrait";
import { parseAuthorProfile } from "@/lib/author-unpack";

const request: AuthorContextInput = {
  userId: "owner",
  accountId: null,
  format: "script",
  purpose: "daily",
  lang: "ru",
};
const author = {
  user_id: "owner",
  status: "confirmed",
  confirmed_at: "2026-03-01T10:00:00Z",
  profile: {
    about: "Кофейня",
    client: "Любители кофе",
    tone: "Коротко",
    taboo: ["Никакой рекламы"],
    stories: [{ title: "Личная история" }],
  },
  memory_portrait: "Обжарка кофе",
  memory_portrait_at: "2026-03-01T11:00:00Z",
};
const analysis = {
  user_id: "owner",
  account_key: "instagram:abc",
  status: "completed",
  analyzed_at: "2026-03-04T10:00:00Z",
  brand_profile:
    "**1. Кто автор и ниша**\nКерамика (https://example.invalid/reel/12)\n2. Аудитория\nОт 20 лет\n3. Форматы\nСкрытые метрики\n4. Формулы хуков\nВопрос\n5. Визуальный стиль и монтаж\nБелый фон\n6. Тон и язык\nПросто\n9. Правила для директа\nСкрытое сообщение",
};
const rows = { author, analysis };
const selected = { ...request, accountId: "abc" };
describe("Production: источник «Базы знаний о тебе»", () => {
  it.each(["image", "carousel", "video", "avatar", "hook", "script"] as const)(
    "использует свежую ручную правку для %s",
    (format) => {
      const ctx = buildAuthorContext({ ...request, format }, rows)!;
      expect(ctx.facts.topic).toBe("Обжарка кофе");
      expect(JSON.parse(ctx.input)).toEqual({
        format,
        purpose: "daily",
        source: "memory",
        facts: ctx.facts,
      });
      expect(ctx.input).not.toMatch(/Керамика|Кофейня|owner|Личная история/);
    },
  );
  it("подтверждённое обновление важнее старого портрета", () => {
    const ctx = buildAuthorContext(request, {
      author: { ...author, confirmed_at: "2026-03-01T12:00:00Z" },
    })!;
    expect(ctx.sources).toEqual(["unpack"]);
    expect(ctx.facts).toEqual({
      topic: "Кофейня",
      audience: "Любители кофе",
      tone: "Коротко",
      limits: "Никакой рекламы",
    });
    expect(ctx.instructions).toContain("Do not invent expertise");
  });
  it("читает стандартные заголовки портрета без исходных историй", () => {
    const portrait = buildMemoryPortrait(
      parseAuthorProfile({ ...author.profile, offer: "Курс бариста" }),
    );
    const ctx = buildAuthorContext(request, { author: { ...author, memory_portrait: portrait } })!;
    expect(ctx.facts).toMatchObject({ topic: "Кофейня", offer: "Курс бариста" });
    expect(ctx.input).not.toContain("Личная история");
  });
  it("не выдаёт черновики, неподтверждённые или чужие данные", () => {
    for (const patch of [
      { status: "review" },
      { confirmed_at: null },
      { profile: null },
      { profile: { ...author.profile, draft: true } },
      { user_id: "someone-else" },
    ]) {
      expect(buildAuthorContext(request, { author: { ...author, ...patch } })).toBeNull();
    }
    expect(buildAuthorContext(request, { analysis })).toBeNull();
    expect(buildAuthorContext({ ...request, accountId: "" }, rows)).toBeNull();
  });
  it("для выбранного аккаунта нет перехода на общую распаковку или соседний аккаунт", () => {
    for (const patch of [
      { account_key: "instagram:def" },
      { user_id: "other" },
      { status: "connected" },
      { analyzed_at: null },
      { brand_profile: "" },
    ]) {
      expect(
        buildAuthorContext(selected, { author, analysis: { ...analysis, ...patch } }),
      ).toBeNull();
    }
    expect(buildAuthorContext(selected, { author })).toBeNull();
    const ctx = buildAuthorContext(selected, rows)!;
    expect(ctx.facts).toEqual({
      topic: "Керамика",
      audience: "От 20 лет",
      hook: "Вопрос",
      style: "Белый фон",
      tone: "Просто",
    });
    expect(ctx.input).not.toMatch(/Обжарка|Кофейня|http|Скрыт|owner|abc/);
  });
  it("не передаёт контакты, токены и не возвращает весь портрет", () => {
    const ctx = buildAuthorContext(request, {
      author: {
        ...author,
        memory_portrait:
          "Керамика\nuser@example.invalid\n+7 (900) 123 45 67\nAPI key: shouldNotAppear\n[уточнить]",
      },
    })!;
    expect(ctx.facts).toEqual({ topic: "Керамика" });
  });
  const fakeDb = () => ({
    from: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn(),
  });
  const link = { user_id: "owner", platform: "instagram", zernio_account_id: "abc" };
  it("проверяет владельца и ключ и в запросе, и в ответе", async () => {
    const db = fakeDb();
    db.maybeSingle
      .mockResolvedValueOnce({ data: link })
      .mockResolvedValueOnce({ data: { ...analysis, account_key: "instagram:other" } });
    expect(await loadAuthorContext(db as never, selected)).toBeNull();
    expect(db.from.mock.calls).toEqual([["social_accounts"], ["account_analyses"]]);
    expect(db.eq.mock.calls).toEqual([
      ["user_id", "owner"],
      ["platform", "instagram"],
      ["zernio_account_id", "abc"],
      ["user_id", "owner"],
      ["account_key", "instagram:abc"],
      ["status", "completed"],
    ]);
    db.maybeSingle.mockRejectedValue(new Error("offline"));
    expect(await loadAuthorContext(db as never, request)).toBeNull();
    expect(db.from).toHaveBeenNthCalledWith(3, "author_profiles");
  });
  it("не читает оставшийся разбор после отключения, при сбое или несовпадении личности", async () => {
    for (const first of [
      { data: null },
      { error: { message: "offline" } },
      { data: { ...link, user_id: "another" } },
      { data: { ...link, platform: "tiktok" } },
    ]) {
      const db = fakeDb();
      db.maybeSingle.mockResolvedValueOnce(first).mockResolvedValue({ data: null });
      expect(await loadAuthorContext(db as never, selected)).toBeNull();
      expect(db.from).not.toHaveBeenCalledWith("account_analyses");
    }
  });
  it("принимает только тот же основной аккаунт до переноса в social_accounts", async () => {
    const db = fakeDb();
    db.maybeSingle
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: link })
      .mockResolvedValueOnce({ data: analysis });
    expect((await loadAuthorContext(db as never, selected))?.facts.topic).toBe("Керамика");
    expect(db.from.mock.calls).toEqual([["social_accounts"], ["profiles"], ["account_analyses"]]);
  });
});
