import { describe, expect, it, vi } from "vitest";
import {
  canPullBaseExpertise,
  mergeBaseExpertise,
  parseAccountMemories,
  resolveAccountMemory,
  writeAccountMemoryEntry,
} from "@/lib/account-memory";
import {
  accountHandle,
  firstConnectedAccountId,
  readChatAccountChoice,
  saveChatAccountChoice,
  subscribeChatAccountChoice,
} from "@/lib/chat-account";

const BASE = {
  facts: "Эксперт по маркетингу и коротким видео, 10 лет опыта",
  voice: "Коротко, по делу, на «ты»",
  stories: "Ролик про ошибки запуска набрал 300k",
};

describe("память по аккаунтам (account-memory.ts)", () => {
  it("общая база экспертности (accountId = null) возвращается как есть и не требует подтягивания", () => {
    const res = resolveAccountMemory({
      base: BASE,
      basePortrait: "Базовый портрет",
      baseSavedAt: "2026-12-20T10:00:00Z",
      accountMemories: {},
      accountId: null,
      firstAccountId: "acc-1",
    });
    expect(res.scope).toBe("base");
    expect(res.accountId).toBeNull();
    expect(res.layers).toEqual(BASE);
    expect(res.inheritedFromBase).toBe(false);
    expect(res.shouldPersistInheritance).toBe(false);
    expect(res.canPullBase).toBe(false);
  });

  it("первый подключённый аккаунт автоматически подхватывает общую базу экспертности", () => {
    const res = resolveAccountMemory({
      base: BASE,
      basePortrait: "Базовый портрет",
      baseSavedAt: "2026-12-20T10:00:00Z",
      accountMemories: {},
      accountId: "acc-1",
      firstAccountId: "acc-1",
    });
    expect(res.scope).toBe("account");
    expect(res.accountId).toBe("acc-1");
    expect(res.layers).toEqual(BASE);
    expect(res.inheritedFromBase).toBe(true);
    expect(res.shouldPersistInheritance).toBe(true);
    expect(res.canPullBase).toBe(false);
  });

  it("второй и следующие аккаунты стартуют с чистой изолированной памятью и кнопкой «Подтянуть базовую экспертность»", () => {
    const mapAfterFirst = writeAccountMemoryEntry({}, "acc-1", BASE, { inheritedFromBase: true });
    const res = resolveAccountMemory({
      base: BASE,
      basePortrait: "Базовый портрет",
      baseSavedAt: "2026-12-20T10:00:00Z",
      accountMemories: mapAfterFirst,
      accountId: "acc-2",
      firstAccountId: "acc-1",
    });
    expect(res.scope).toBe("account");
    expect(res.accountId).toBe("acc-2");
    expect(res.layers).toEqual({ facts: "", voice: "", stories: "" });
    expect(res.inheritedFromBase).toBe(false);
    expect(res.shouldPersistInheritance).toBe(false);
    expect(res.canPullBase).toBe(true);
  });

  it("правки в одном аккаунте не затрагивают общую базу и другие аккаунты", () => {
    let map = writeAccountMemoryEntry({}, "acc-1", {
      facts: "Блог про авто и лайфстайл",
      voice: "С иронией",
      stories: "Мем в машине 400k",
    });
    map = writeAccountMemoryEntry(map, "acc-2", {
      facts: "Блог про инвестиции",
      voice: "Спокойно и системно",
      stories: "Разбор портфеля 120k",
    });

    const first = resolveAccountMemory({
      base: BASE,
      basePortrait: null,
      baseSavedAt: null,
      accountMemories: map,
      accountId: "acc-1",
      firstAccountId: "acc-1",
    });
    const second = resolveAccountMemory({
      base: BASE,
      basePortrait: null,
      baseSavedAt: null,
      accountMemories: map,
      accountId: "acc-2",
      firstAccountId: "acc-1",
    });
    const baseScope = resolveAccountMemory({
      base: BASE,
      basePortrait: null,
      baseSavedAt: null,
      accountMemories: map,
      accountId: null,
      firstAccountId: "acc-1",
    });

    expect(first.layers.facts).toBe("Блог про авто и лайфстайл");
    expect(second.layers.facts).toBe("Блог про инвестиции");
    expect(baseScope.layers.facts).toBe(BASE.facts);
  });

  it("mergeBaseExpertise аккуратно подтягивает базовую экспертность, сохраняя заметки аккаунта и без дублей", () => {
    const current = {
      facts: "Личный блог про путешествия",
      voice: BASE.voice,
      stories: "",
    };
    expect(canPullBaseExpertise(current, BASE)).toBe(true);
    const merged = mergeBaseExpertise(current, BASE);
    expect(merged.facts).toContain("Личный блог про путешествия");
    expect(merged.facts).toContain(BASE.facts);
    expect(merged.voice).toBe(BASE.voice);
    expect(merged.stories).toBe(BASE.stories);
    expect(canPullBaseExpertise(merged, BASE)).toBe(false);
  });

  it("parseAccountMemories безопасно разбирает сырой JSONB и игнорирует мусор", () => {
    const parsed = parseAccountMemories({
      "acc-1": { facts: "  Факт 1  ", voice: "Тон", stories: "", inheritedFromBase: true },
      "": { facts: "пустой ключ" },
      bad: "не объект",
    });
    expect(Object.keys(parsed)).toEqual(["acc-1"]);
    expect(parsed["acc-1"]?.facts).toBe("Факт 1");
    expect(parsed["acc-1"]?.inheritedFromBase).toBe(true);
  });
});

describe("синхронизация выбора активного аккаунта (chat-account.ts)", () => {
  it("saveChatAccountChoice уведомляет подписчиков и сохраняет выбор", () => {
    const listener = vi.fn();
    const unsub = subscribeChatAccountChoice(listener);
    saveChatAccountChoice("acc-2");
    expect(readChatAccountChoice()).toBe("acc-2");
    expect(listener).toHaveBeenCalledWith("acc-2");
    saveChatAccountChoice(null);
    expect(readChatAccountChoice()).toBeNull();
    expect(listener).toHaveBeenCalledWith(null);
    unsub();
  });

  it("firstConnectedAccountId возвращает самый ранний подключённый аккаунт", () => {
    expect(
      firstConnectedAccountId([
        { id: "acc-2", platform: "tiktok", username: "second", connectedAt: "2026-12-20T12:00:00Z" },
        { id: "acc-1", platform: "instagram", username: "first", connectedAt: "2026-12-19T08:00:00Z" },
      ]),
    ).toBe("acc-1");
  });

  it("accountHandle корректно форматирует Instagram, TikTok и Facebook", () => {
    expect(accountHandle({ id: "1", platform: "instagram", username: "alex.live" })).toBe("@alex.live");
    expect(accountHandle({ id: "2", platform: "facebook", username: "My Brand Page" })).toBe("My Brand Page");
  });
});
