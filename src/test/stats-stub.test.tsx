import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StatsStub } from "@/components/cabinet/StatsStub";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

describe("StatsStub", () => {
  it("shows the section under a grey translucent note «Раздел в разработке. Скоро откроем»", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <StatsStub>
          <h1>Статистика</h1>
        </StatsStub>
      </LangProvider>,
    );
    expect(screen.getByText("Статистика", { selector: "h1" })).toBeTruthy();
    const note = screen.getByTestId("stats-stub-note");
    expect(note.textContent).toBe("Раздел в разработке. Скоро откроем");
    const wrap = screen.getByTestId("stats-stub");
    expect(wrap.className).toContain("relative");
    expect(wrap.innerHTML).not.toMatch(/violet|purple|fuchsia|[\u2013\u2014]/);
  });
});
