import { describe, it, expect } from "vitest";
import { formatOkiParagraphs, OKI_PARAGRAPHS_RULE } from "./cabinet-help";
import { humanizeRussianText } from "./text-humanizer.server";
import { parseChatBlocks } from "./chat-markdown";

const WALL = "• У тебя уже есть база, так что могу сразу собрать следующий шаг. Есть свои видео в галерее, или удобнее начать со сценария или идеи? Если видео есть - прикрепи его прямо здесь через «+», и я сделаю Reels. Если видео нет - напишу сценарий здесь.";

describe("абзацы ответов OKI", () => {
  it("правило вёрстки есть в промпте", () => {
    expect(OKI_PARAGRAPHS_RULE).toContain("\\n\\n");
    expect(OKI_PARAGRAPHS_RULE).toContain("1-2 предложения");
    expect(OKI_PARAGRAPHS_RULE).toContain("2+ действительно параллельных");
    expect(OKI_PARAGRAPHS_RULE).not.toContain("—");
  });
  it("убирает одиночный маркер и разбивает стену текста", () => {
    const out = formatOkiParagraphs(WALL);
    expect(out.startsWith("•")).toBe(false);
    expect(out.split("\n\n")).toHaveLength(2);
  });
  it("абзацы переживают humanizeRussianText", () => {
    const out = humanizeRussianText(formatOkiParagraphs(WALL));
    expect(out.split("\n\n").length).toBe(2);
    expect(humanizeRussianText("Первый абзац.\n\nВторой абзац.")).toBe("Первый абзац.\n\nВторой абзац.");
  });
  it("не трогает настоящие списки и уже разбитый текст", () => {
    const list = "Варианты:\n- первый\n- второй";
    expect(formatOkiParagraphs(list)).toBe(list);
    expect(formatOkiParagraphs("Раз. Два.")).toBe("Раз. Два.");
  });
  it("рендер не делает список из одного пункта", () => {
    expect(parseChatBlocks("• Один абзац.").map((b) => b.type)).toEqual(["p"]);
    expect(parseChatBlocks("- а\n- б").map((b) => b.type)).toEqual(["ul"]);
    expect(parseChatBlocks("А.\n\nБ.").map((b) => b.type)).toEqual(["p", "p"]);
  });
});

