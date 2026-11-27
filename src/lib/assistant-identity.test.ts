import { describe, expect, it } from "vitest";
import { ASSISTANT_IDENTITY_RU, appGuideRu, isIdentityQuestion, mentionsProvider } from "./cabinet-help";

describe("assistant never names a model or provider", () => {
  it("recognises questions about the creator and the model", () => {
    for (const q of ["Кто твой создатель?", "кто твой создатель", "На какой модели ты работаешь?", "Кто тебя создал", "Ты ChatGPT?", "what model are you", "Какая у тебя модель?"])
      expect(isIdentityQuestion(q), q).toBe(true);
    for (const q of ["Что в календаре на завтра?", "Тут?", "Как подключить Instagram?", "Сделай хуки про Google Ads для клиентов"])
      expect(isIdentityQuestion(q), q).toBe(false);
  });

  it("the canned answer is informal, short-dash only and names nobody", () => {
    expect(ASSISTANT_IDENTITY_RU).toContain("тебе");
    expect(ASSISTANT_IDENTITY_RU).toContain("«Хитрые Reels»");
    expect(ASSISTANT_IDENTITY_RU).not.toMatch(/—|–/);
    expect(mentionsProvider(ASSISTANT_IDENTITY_RU)).toBe(false);
    expect(mentionsProvider("Меня создала OpenAI")).toBe(true);
  });

  it("the help prompt carries the rule", () => {
    expect(appGuideRu()).toContain("Никогда не называй OpenAI");
    expect(appGuideRu()).toContain(ASSISTANT_IDENTITY_RU);
    expect(appGuideRu()).toContain("Не обещай фиксированное число роликов");
  });
});
