import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DirectionSection } from "@/components/cabinet/DirectionSection";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

describe("раздел «Направление»", () => {
  it("shows the direction card that opens the shared DirectionDialog", async () => {
    const { EMPTY_BRIEF } = await import("@/lib/cabinet-content");
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <DirectionSection brief={{ ...EMPTY_BRIEF, niche: "realty", nicheSubtype: "realtor" }} onChange={() => {}} />
      </LangProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Направление");
    const card = screen.getByTestId("profile-niche-card");
    expect(card.textContent).toContain("Недвижимость");
    expect(screen.getByRole("button", { name: /Изменить направление/ })).toBeTruthy();
    expect(card.textContent).not.toMatch(/ниш/i);
  });
});
