import { describe, expect, it } from "vitest";
import { activeTopicPromptBlock, isActiveTopicFollowUp } from "./oki-active-topic";
import { startInChatAnswer } from "./cabinet-help";

const history = [
  { role: "user" as const, text: "Разбор чужого Reels: https://instagram.com/reel/abc" },
  { role: "assistant" as const, text: "Пришли ссылку на Reels, и я разберу хук, темп и сценарий." },
];

describe("активная тема чата", () => {
  it("«И что делать?» в начатом сценарии - продолжение, не общий старт", () => {
    expect(isActiveTopicFollowUp("И что делать?", history)).toBe(true);
    expect(isActiveTopicFollowUp("Что делать?", history)).toBe(true);
    const block = activeTopicPromptBlock(history, "ru")!;
    expect(block).toMatch(/продолжай именно эту тему/);
    expect(block).toContain("Разбор чужого Reels");
    expect(block).not.toMatch(/—/);
  });
  it("без истории заготовки работают как раньше", () => {
    expect(isActiveTopicFollowUp("Что делать?", [])).toBe(false);
    expect(startInChatAnswer("Что делать?")).not.toBeNull();
    expect(activeTopicPromptBlock(undefined)).toBeNull();
  });
  it("явный выбор другой функции - не продолжение", () => {
    expect(isActiveTopicFollowUp("Подключить аккаунт", history)).toBe(false);
  });
});
