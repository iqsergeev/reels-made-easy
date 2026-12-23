import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { connectAccountGuide, neuralVideoGuide, okiChatSuggestionChips, okiChipGuideAnswer, resolveOkiNextChips } from "./oki-next-steps";
import { fallbackHelpText, HELP_SECTION_LABEL } from "./cabinet-help";

const PAID_ONLY = ["Экспресс-распаковка", "Создать видео нейросетями", "Сделать карусель", "Разобрать аккаунт", "Создать картинки"];


describe("OKI demo chips", () => {
  it("never offers paid-only chips without subscription", () => {
    for (const q of ["Да, я здесь!", undefined]) { // после выбора действия чипов нет вовсе
      for (const socials of [0, 1]) {
        const labels = okiChatSuggestionChips("ru", q, { paid: false, socials, lastAnswer: "Ок [[oki-next:neural,carousel,unpack,audit]]" }).map((c) => c.label);
        for (const bad of PAID_ONLY) expect(labels).not.toContain(bad);
        expect(labels.length).toBeGreaterThanOrEqual(2);
      }
    }
    const llm = resolveOkiNextChips("Текст [[oki-next:neural,carousel,images,audit]]", { lang: "ru", socials: 0, hasInstagram: false, paid: false, hasKnowledge: false });
    for (const bad of PAID_ONLY) expect(llm.chips.map((c) => c.label)).not.toContain(bad);
  });
  it("uses «Сделать видео с подложкой»", () => {
    const labels = okiChatSuggestionChips("ru", "Да, я здесь!", { paid: false }).map((c) => c.label);
    expect(labels).toContain("Сделать видео с подложкой");
    expect(readFileSync("src/lib/oki-next-steps.ts", "utf8")).not.toContain("подложку + хук");
  });
  it("after an action is chosen no generic chips", () => {
    for (const q of ["Сделать видео с подложкой", "Подключить аккаунт", "Придумать Reels", "Вложение: clip.mp4 [video]"])
      expect(okiChatSuggestionChips("ru", q, { paid: true, socials: 1 })).toEqual([]);
    expect(okiChatSuggestionChips("ru", "Да", { paid: true, actionInProgress: true })).toEqual([]);
  });
  it("paid users still get neural chips", () => {
    const labels = okiChatSuggestionChips("ru", "Да, я здесь!", { paid: true, socials: 1 }).map((c) => c.label);
    expect(labels).toContain("Создать видео нейросетями");
  });
});

describe("OKI section names", () => {
  it("no «Производство» in OKI copy", () => {
    for (const f of ["cabinet-help.ts", "cabinet-help.server.ts", "oki-act.ts", "chat-greeting.ts", "next-step.ts", "chat-proactive.ts", "oki-feedback.ts"])
      expect(readFileSync("src/lib/" + f, "utf8").replace(/\/\/.*|\/\*[\s\S]*?\*\//g, "")).not.toMatch(/Производств/);
    expect(HELP_SECTION_LABEL.studio.ru).not.toBe("Контент-завод");
  });
  it("neural video never points to MCP or «Производство»", () => {
    for (const paid of [true, false]) {
      const t = neuralVideoGuide("ru", paid);
      expect(t).not.toMatch(/MCP|Производств|—/);
      expect(okiChipGuideAnswer("Создать видео нейросетями", null, "ru", paid)?.text).toBe(t);
    }
    expect(neuralVideoGuide("ru", false)).toMatch(/подписк/);
    expect(neuralVideoGuide("ru", true)).toMatch(/прямо здесь в чате/);
    expect(neuralVideoGuide("ru", true)).not.toMatch(/Контент-завод|cabinet:studio/);
    expect(fallbackHelpText("Создать видео нейросетями", "ru")).not.toMatch(/MCP|Производств/);
  });
});

describe("connect account reply", () => {
  it("stays inside chat without sending user to another tab", () => {
    for (const c of [true, false]) {
      const t = connectAccountGuide("ru", c);
      expect(t).not.toMatch(/cabinet:socials|Зайди в|Открой \[Подключить аккаунт\]|—|\bвы\b|zernio/i);
      expect(t).toMatch(/прямо здесь/);
    }
  });
});
