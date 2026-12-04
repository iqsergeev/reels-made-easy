import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProfileSettings, type ProfileSettingsProps } from "@/components/cabinet/ProfileSettings";

vi.mock("@/components/cabinet/SocialNetworksCard", () => ({
  SocialNetworksCard: () => <div>socials</div>,
}));
vi.mock("@/components/cabinet/NicheCard", () => ({ NicheCard: () => <div>niche</div> }));
vi.mock("@/components/cabinet/keyword-bots/KeywordBotsEntryCard", () => ({
  KeywordBotsEntryCard: () => <div data-testid="kw-card">kw</div>,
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

describe("«Кодовые слова» в «Режимах»", () => {
  it("card is on the Modes screen", () => {
    render(<ProfileSettings {...base} part="profile" />);
    expect(screen.getByTestId("modes-keyword-bots")).toBeTruthy();
    expect(screen.getByTestId("kw-card")).toBeTruthy();
  });
  it("Socials has no Modes block", () => {
    render(<ProfileSettings {...base} part="socials" />);
    expect(screen.getByTestId("socials-screen")).toBeTruthy();
    expect(screen.queryByTestId("kw-card")).toBeNull();
  });
});
