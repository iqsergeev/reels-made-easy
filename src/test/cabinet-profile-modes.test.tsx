import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CabinetProfile } from "@/components/cabinet/CabinetProfile";
import { DirectionSection } from "@/components/cabinet/DirectionSection";
import { LangProvider } from "@/lib/i18n";

afterEach(() => cleanup());

describe("«Режимы» section", () => {
  it("has the heading and exactly two blocks: Reels mode and autopilot music", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetProfile />
      </LangProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Режимы");
    expect(screen.getByTestId("profile-reels-mode")).toBeTruthy();
    expect(screen.getByTestId("profile-autopilot-music")).toBeTruthy();
    expect(screen.getByTestId("cabinet-profile").querySelectorAll("section")).toHaveLength(2);
    expect(screen.queryByTestId("profile-niche-card")).toBeNull();
    expect(screen.queryByTestId("modes-keyword-bots")).toBeNull();
  });
});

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
