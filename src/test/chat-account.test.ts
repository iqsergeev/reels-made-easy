import { describe, expect, it } from "vitest";
import { accountHandle, resolveChatAccount } from "@/lib/chat-account";

const acc = (id: string, primary = false) => ({ id, platform: "instagram" as const, username: id, primary });

describe("активный аккаунт в контексте «Чата»", () => {
  it("без сохранённого выбора берёт основной аккаунт", () => {
    expect(resolveChatAccount([acc("a"), acc("b", true)], undefined)?.id).toBe("b");
  });
  it("сохранённый выбор важнее, если аккаунт ещё подключён", () => {
    expect(resolveChatAccount([acc("a"), acc("b", true)], "a")?.id).toBe("a");
    expect(resolveChatAccount([acc("a"), acc("b", true)], "gone")?.id).toBe("b");
  });
  it("«Без аккаунта» - только по выбору человека или если аккаунтов нет", () => {
    expect(resolveChatAccount([acc("a")], null)).toBeNull();
    expect(resolveChatAccount([], undefined)).toBeNull();
  });
  it("ник с @", () => {
    expect(accountHandle({ id: "1", platform: "tiktok", username: "alex" })).toBe("@alex");
    expect(accountHandle({ id: "1", platform: "tiktok", username: "@alex" })).toBe("@alex");
  });
});
