import { describe, expect, it } from "vitest";
import { detectOkiDialogueStage, okiChatSuggestionChips, okiNextPromptRule } from "./oki-next-steps";

const PROD = ["Сделать видео с подложкой", "Придумать Reels"];
const labels = (c: { label: string }[]) => c.map((x) => x.label);

describe("контекстные шаги OKI по этапу диалога", () => {
  it("на этапе стратегии и распаковки не предлагает видео и Reels", () => {
    const chips = okiChatSuggestionChips("ru", "Хочу понять своё позиционирование и аудиторию", {
      lastAnswer: "Давай соберём гипотезу позиционирования: кто твоя аудитория и какие у тебя границы? [[oki-next:backing,ideas]]",
      paid: false,
    });
    const l = labels(chips);
    for (const p of PROD) expect(l).not.toContain(p);
    expect(l).toEqual(["Продолжить распаковку", "Уточнить позиционирование", "Перейти к направлениям контента"]);
  });
  it("стратегия по ответу OKI, даже если человек ответил коротко", () => {
    expect(detectOkiDialogueStage("Мне интересны путешествия и психология", "Это хорошая основа для концепции, но пока это гипотеза, а не стратегия.")).toBe("strategy");
  });
  it("на этапе контента - хуки, сценарий, контент-план", () => {
    const l = labels(okiChatSuggestionChips("ru", "Перейти к направлениям контента", { lastAnswer: "Вот 3 рубрики для тебя", paid: true }));
    expect(l).toEqual(["Придумать хуки", "Написать сценарий", "Собрать контент-план"]);
    for (const p of PROD) expect(l).not.toContain(p);
  });
  it("явная просьба о видео - этап производства", () => {
    expect(detectOkiDialogueStage("Хочу сделать видео для рилс", "Есть ли у тебя свои видео?")).toBe("production");
    expect(detectOkiDialogueStage("Вложение: clip.mp4 [video]", "")).toBe("production");
  });
  it("вне стратегии производственные шаги остаются", () => {
    const l = labels(okiChatSuggestionChips("ru", "Привет", { lastAnswer: "Привет! Чем займёмся?", paid: false }));
    expect(l.some((x) => PROD.includes(x))).toBe(true);
  });
  it("без ссылок на другие разделы кабинета", () => {
    for (const q of ["Уточнить позиционирование", "Перейти к направлениям контента", "Продолжить распаковку"]) {
      for (const c of okiChatSuggestionChips("ru", q, { lastAnswer: "Ок", paid: true })) {
        expect(c.prompt).not.toMatch(/cabinet:|\/cabinet|Контент-завод|http/);
      }
    }
    expect(okiNextPromptRule()).toContain("без переходов в другие разделы");
    expect(okiNextPromptRule()).not.toContain("—");
  });
});
