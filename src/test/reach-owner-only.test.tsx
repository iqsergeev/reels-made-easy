import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NO_FEATURES, effectiveFeatures, parseViewAs } from "@/lib/user-features";
import { StudioTypeTabs } from "@/components/cabinet/StudioTypeTabs";
import { ViewAsUserBanner } from "@/components/cabinet/ViewAsUserBanner";
import { ReachReelsSoon } from "@/components/cabinet/ReachReelsSoon";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";

afterEach(cleanup);

const wrap = (ui: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{ui}</LangProvider>);

describe("user features and view-as mode", () => {
  it("only known modes are accepted", () => {
    expect(parseViewAs("user")).toBe("user");
    expect(parseViewAs("user-nosub")).toBe("user-nosub");
    expect(parseViewAs("admin")).toBe("off");
    expect(parseViewAs(null)).toBe("off");
  });

  it("view-as hides admin features only for admins, never grants anything", () => {
    const owner = { reach: true, admin: true };
    expect(effectiveFeatures(owner, "off")).toEqual(owner);
    expect(effectiveFeatures(owner, "user")).toEqual(NO_FEATURES);
    expect(effectiveFeatures(owner, "user-nosub")).toEqual(NO_FEATURES);
    // У обычного пользователя режим ничего не меняет.
    expect(effectiveFeatures(NO_FEATURES, "user")).toEqual(NO_FEATURES);
    expect(effectiveFeatures({ reach: true, admin: false }, "user")).toEqual({ reach: true, admin: false });
  });
});

describe("reach tab «Скоро»", () => {
  it("closed reach tab gets the «Скоро» badge and no lead", () => {
    wrap(<StudioTypeTabs value="reach" onChange={vi.fn()} reachSoon visibleKinds={["regular", "reach"]} />);
    const tab = screen.getByRole("tab", { name: new RegExp(ru.studio.reach) });
    expect(tab).toHaveTextContent(ru.studio.soon);
    expect(screen.queryByText(ru.studio.reachLead)).toBeNull();
  });

  it("open reach tab has no badge", () => {
    wrap(<StudioTypeTabs value="reach" onChange={vi.fn()} visibleKinds={["regular", "reach"]} />);
    const tab = screen.getByRole("tab", { name: new RegExp(ru.studio.reach) });
    expect(tab).not.toHaveTextContent(ru.studio.soon);
    expect(screen.getByText(ru.studio.reachLead)).toBeInTheDocument();
  });

  it("the «Скоро» screen has no reels base and no subscribe bar", () => {
    const { container } = wrap(<ReachReelsSoon />);
    expect(screen.getByText(ru.studio.reachSoonBody)).toBeInTheDocument();
    expect(container.querySelector("[data-sticky-cta]")).toBeNull();
    expect(screen.queryByText(ru.reach.templatesTitle)).toBeNull();
  });
});

describe("view-as banner", () => {
  it("shows the mode, exits and toggles «без подписки»", () => {
    const onMode = vi.fn();
    wrap(<ViewAsUserBanner mode="user" onMode={onMode} />);
    expect(screen.getByRole("region", { name: ru.ownerTest.viewAsBanner })).toHaveTextContent(
      `${ru.ownerTest.viewAsBanner} - ${ru.ownerTest.viewAsExit}`,
    );
    fireEvent.click(screen.getByRole("button", { name: ru.ownerTest.viewAsExit }));
    expect(onMode).toHaveBeenLastCalledWith("off");
    fireEvent.click(screen.getByRole("button", { name: ru.ownerTest.viewAsNoSubOff }));
    expect(onMode).toHaveBeenLastCalledWith("user-nosub");
  });
});
