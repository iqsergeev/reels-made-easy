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
  it("превью рисует отдельные плашки на каждый абзац", () => {
    render(<PodlozhkaPreview text={"Юбилей компании. Контракт на 900 тысяч. Ты тоже так можешь."} mode="scenario" testId="p" />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("Юбилей");
    expect(previewParagraphs("Юбилей компании. Контракт на 900 тысяч. Ты тоже так можешь.", "scenario")).toHaveLength(3);
  });
});
