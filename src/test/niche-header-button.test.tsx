import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NicheHeaderButton } from "@/components/cabinet/NicheHeaderButton";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("NicheHeaderButton", () => {
  it("shows the niche label and opens the profile niche section", () => {
    const onOpen = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <NicheHeaderButton label="Эксперт / консультант" onOpen={onOpen} />
      </LangProvider>,
    );
    const btn = screen.getByRole("button", { name: ru.page.nicheHeaderOpen("Эксперт / консультант") });
    expect(btn).toHaveTextContent(ru.page.nicheHeader("Эксперт / консультант"));
    expect(btn.className).toMatch(/hover:underline/);
    expect(btn.className).toMatch(/cursor-pointer/);
    fireEvent.click(btn);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
