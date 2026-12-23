import { describe, expect, it } from "vitest";
import { okiChatSuggestionChips } from "./oki-next-steps";
import { contentPlanNeedNicheText } from "./oki-approved-rules";

const OFF = ["Придумать хуки", "Написать сценарий"];

describe("OKI держит пользователя внутри контент-плана", () => {
  it("после «Собрать контент-план» нет сторонних кнопок", () => {
    const chips = okiChatSuggestionChips("ru", "Собрать контент-план", { lastAnswer: contentPlanNeedNicheText("ru"), answerKind: "text" });
    expect(chips.map((c) => c.label).filter((l) => OFF.includes(l))).toEqual([]);
    expect(chips).toEqual([]);
  });
  it("ответ на уточнение по плану тоже без хуков/сценария", () => {
    const chips = okiChatSuggestionChips("ru", "Блог про бобров, привлекаем мам", {
      lastAnswer: "Отлично, собираю контент-план на 7 дней. Цель - охваты или заявки?",
      answerKind: "text",
    });
    expect(chips.map((c) => c.label).filter((l) => OFF.includes(l))).toEqual([]);
  });
  it("текст уточнения на ты и без длинного тире", () => {
    const t = contentPlanNeedNicheText("ru");
    expect(t).not.toContain("\u2014");
    expect(t).toMatch(/план на 7 дней/);
  });
});
