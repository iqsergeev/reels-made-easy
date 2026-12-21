import { describe, expect, it } from "vitest";
import { appGuideRu, connectedAccountsPromptRule, unknownAccountsPromptRule, verifiedConnectedAccounts } from "./cabinet-help";
import { voiceGuideRu } from "./cabinet-help.server";

describe("OKI - правки по тесту Кости", () => {
  it("ник из профиля без активной интеграции не считается подключением", () => {
    const v = verifiedConnectedAccounts([
      { platform: "instagram", username: "masyana.world", id: null },
      { platform: "tiktok", username: "x", id: "  " },
    ]);
    expect(v).toEqual([]);
    const rule = connectedAccountsPromptRule(v);
    expect(rule).not.toContain("Уже подключены");
    expect(rule).toContain("НЕ подключение");
  });
  it("реальная активная интеграция - подключена, повторно не предлагаем", () => {
    const v = verifiedConnectedAccounts([{ platform: "instagram", username: "masyana.world", id: "acc_1" }]);
    expect(v).toEqual([{ platform: "instagram", username: "masyana.world" }]);
    const rule = connectedAccountsPromptRule(v);
    expect(rule).toContain("Уже подключены: Instagram @masyana.world");
    expect(rule).toContain("НИКОГДА не предлагай");
  });
  it("неизвестный статус - не утверждаем подключение", () => {
    expect(unknownAccountsPromptRule()).toContain("не утверждай, что аккаунт подключён");
  });
  it("перед подложкой уточняем цель и наличие видео", () => {
    for (const p of [appGuideRu(), voiceGuideRu()]) {
      expect(p).toContain("есть ли у него свои видео");
      expect(p).not.toContain("cabinet:studio");
    }
  });
  it("знакомство: не только Reels, другие форматы и контент-процесс", () => {
    for (const p of [appGuideRu(), voiceGuideRu()]) {
      expect(p).toContain("не только с Reels");
      expect(p).toContain("другими форматами контента");
      expect(p).toContain("контент-процесса");
      expect(p).not.toContain("—");
    }
  });
});
