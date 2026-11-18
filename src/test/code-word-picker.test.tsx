import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CodeWordPicker } from "@/components/cabinet/CodeWordPicker";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("CodeWordPicker", () => {
  it("puts «Без кодового слова» first and selects it by default", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CodeWordPicker mode="none" word="" onMode={vi.fn()} onWord={vi.fn()} />
      </LangProvider>,
    );
    const options = screen.getAllByRole("button").map((el) => el.textContent);
    expect(options).toEqual([ru.codeWords.none, ru.codeWords.single, ru.codeWords.perReel]);
    expect(screen.getByRole("button", { name: ru.codeWords.none })).toHaveAttribute("aria-pressed", "true");
  });
});
