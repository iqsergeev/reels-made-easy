import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PodlozhkaPreview } from "@/components/cabinet/PodlozhkaPreview";
import { previewParagraphs } from "@/lib/podlozhka-project";
import { scenarioScreenParagraphs } from "@/lib/scenario-samples";

describe("превью 9:16 - абзацы как в рендере", () => {
  it("пустые строки - абзацы", () => {
    expect(previewParagraphs("Раз.\n\nДва.\n\nТри.", "scenario")).toEqual(["Раз.", "Два.", "Три."]);
  });
  it("одиночные переносы - тоже абзацы", () => {
    expect(scenarioScreenParagraphs("Первый абзац\nВторой абзац\nТретий")).toHaveLength(3);
  });
  it("сплошной текст режется по предложениям не больше чем на 3", () => {
    const p = scenarioScreenParagraphs("Один. Два! Три? Четыре. Пять.");
    expect(p).toHaveLength(3);
    expect(p.join(" ")).toBe("Один. Два! Три? Четыре. Пять.");
  });
  it("больше 3 абзацев склеиваются в последний", () => {
    expect(scenarioScreenParagraphs("а\n\nб\n\nв\n\nг")).toEqual(["а", "б", "в г"]);
  });
  it("закрывающие кавычки и скобки остаются в конце предыдущего предложения", () => {
    const sample =
      "После 4 лет работы он при всём отделе закрыл мой проект на 2 миллиона и убрал моё имя из списка. " +
      "Я спросил: «Ты серьёзно меня просто вычеркнул?!» Он молча сложил папку и вышел из зала. " +
      "А на следующий день утром мне прислали его черновик договора...";
    const parts = scenarioScreenParagraphs(sample);
    expect(parts.length).toBeGreaterThanOrEqual(2);
    expect(parts[0]).toMatch(/вычеркнул\?!»$/);
    expect(parts[1]).toMatch(/^Он молча/);
    for (const part of parts) {
      expect(part).not.toMatch(/^[»"'”’)\]]/);
    }

    const withOtherQuotes =
      'Он сказал: "Хватит!" (Ты серьёзно?) «Потом поговорим…» И вышел.';
    const parts2 = scenarioScreenParagraphs(withOtherQuotes);
    for (const part of parts2) {
      expect(part).not.toMatch(/^[»"'”’)\]]/);
    }
    expect(parts2.join(" ")).toBe(withOtherQuotes);
  });
  it("превью рисует отдельные плашки на каждый абзац", () => {
    render(<PodlozhkaPreview text={"Юбилей компании. Контракт на 900 тысяч. Ты тоже так можешь."} mode="scenario" testId="p" />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Юбилей");
    expect(previewParagraphs("Юбилей компании. Контракт на 900 тысяч. Ты тоже так можешь.", "scenario")).toHaveLength(3);
  });
});
