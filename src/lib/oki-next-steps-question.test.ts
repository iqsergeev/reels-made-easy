import { describe, expect, it } from "vitest";
import { okiChatSuggestionChips, okiQuestionAnswerChips, detectOkiStageChoice } from "./oki-next-steps";

const SCREEN = "Соберу тебе контент-план прямо здесь.\n\nУ тебя уже есть свои видео для подложек, или удобнее начать со сценариев и идей под твой профиль?";
const base = { socials: 0, hasInstagram: false, paid: false };

describe("подсказки после вопроса OKI", () => {
  it("кейс со скриншота: варианты ответа вместо статичных чипов", () => {
    const chips = okiChatSuggestionChips("ru", "Собрать контент-план", { ...base, lastAnswer: SCREEN });
    expect(chips.map((c) => c.label)).toEqual(["Есть свои видео для подложек", "Начать со сценариев и идей под твой профиль"]);
    expect(chips.map((c) => c.prompt)).not.toContain("Собрать контент-план");
    expect(chips.map((c) => c.label)).not.toContain("Придумать хуки");
    expect(chips.every((c) => !c.label.includes("—"))).toBe(true);
  });
  it("открытый вопрос - блок не показываем", () => {
    expect(okiChatSuggestionChips("ru", "Написать сценарий", { ...base, lastAnswer: "Сделаю сценарий. Про что будет ролик?" })).toEqual([]);
    expect(okiChatSuggestionChips("ru", "Придумать хуки", { ...base, lastAnswer: "Для какой аудитории хуки?" })).toEqual([]);
  });
  it("вопрос с меткой oki-next тоже без статичных чипов", () => {
    const chips = okiChatSuggestionChips("ru", "Собрать контент-план", { ...base, lastAnswer: "Какая у тебя ниша? [[oki-next:hooks,script]]" });
    expect(chips).toEqual([]);
  });
  it("выбранный шаг не повторяется в подсказках этапа", () => {
    const answer = "Вот контент-план на неделю: рубрики, хуки и темы.";
    for (const [user, id] of [["Собрать контент-план", "plan"], ["Придумать хуки", "hooks"], ["Написать сценарий", "script"]] as const) {
      const ids = okiChatSuggestionChips("ru", user, { ...base, lastAnswer: answer }).map((c) => c.id);
      expect(ids).not.toContain(id);
      expect(ids.length).toBeGreaterThanOrEqual(2);
    }
  });
  it("разбор вариантов и выбора", () => {
    expect(okiQuestionAnswerChips("Хочешь короткий ролик или длинный?").map((c) => c.label)).toEqual(["Короткий ролик", "Длинный"]);
    expect(okiQuestionAnswerChips("Без вопроса.")).toEqual([]);
    expect(detectOkiStageChoice("Собрать контент-план")).toBe("plan");
    expect(detectOkiStageChoice("расскажи про контент-план подробно для меня")).toBeNull();
  });
});
