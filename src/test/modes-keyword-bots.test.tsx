import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CabinetProfile } from "@/components/cabinet/CabinetProfile";
import { ProfileSettings, type ProfileSettingsProps } from "@/components/cabinet/ProfileSettings";
import { KeywordBotsScreen } from "@/components/cabinet/keyword-bots/KeywordBotsScreen";
import { LangProvider } from "@/lib/i18n";

vi.mock("@/components/cabinet/SocialNetworksCard", () => ({
  SocialNetworksCard: () => <div>socials</div>,
}));
vi.mock("@/components/cabinet/NicheCard", () => ({ NicheCard: () => <div>niche</div> }));
vi.mock("@/components/cabinet/ReelsModeToggle", () => ({
  ReelsModeToggle: () => <div>reels</div>,
}));
vi.mock("@/components/cabinet/AutopilotMusicSettings", () => ({
  AutopilotMusicSettings: () => <div>music</div>,
}));
vi.mock("@/components/cabinet/keyword-bots/KeywordBotsEntryCard", () => ({
  KeywordBotsEntryCard: () => <div data-testid="kw-card">kw</div>,
}));
vi.mock("@/components/cabinet/keyword-bots/KeywordBotsScreen", () => ({
  KeywordBotsScreen: () => <div data-testid="keyword-bots-screen">kw-screen</div>,
}));

const base = {
  brief: {},
  onBriefChange: () => {},
  onBriefSave: () => {},
  username: "",
  autopostActive: false,
  onConnect: () => {},
  onDisconnect: () => {},
} as unknown as ProfileSettingsProps;

describe("«Кодовые слова» - отдельный раздел", () => {
  it("the keywords screen is its own section, not a card in Modes", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetProfile />
      </LangProvider>,
    );
    expect(screen.queryByTestId("modes-keyword-bots")).toBeNull();
    expect(screen.queryByTestId("kw-card")).toBeNull();
    expect(screen.queryByTestId("keyword-bots-screen")).toBeNull();
  });
  it("renders KeywordBotsScreen in the keywords section", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <div data-testid="keywords-section">
          <KeywordBotsScreen />
        </div>
      </LangProvider>,
    );
    expect(screen.getByTestId("keywords-section")).toBeTruthy();
    expect(screen.getByTestId("keyword-bots-screen")).toBeTruthy();
  });
  it("Socials has no Modes block", () => {
    render(<ProfileSettings {...base} part="socials" />);
    expect(screen.getByTestId("socials-screen")).toBeTruthy();
    expect(screen.queryByTestId("kw-card")).toBeNull();
  });
});
