import { act as rtlAct, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/onboarding-chat.functions", () => ({
  getOnboardingChat: vi.fn(),
  onboardingChatAct: vi.fn(),
}));

import { OnboardingChat } from "@/components/cabinet/OnboardingChat";
import { LangProvider } from "@/lib/i18n";
import { ru } from "@/lib/cabinet-i18n/ru";
import { ONB_START } from "@/lib/onboarding-chat";
import {
  ONB_THEME_KEY,
  parseOnbThemeChoice,
  resolveOnbTheme,
} from "@/lib/onboarding-theme";

type Listener = (e: { matches: boolean }) => void;
let systemDark = false;
let listeners: Listener[] = [];

function installMatchMedia() {
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query.includes("dark") ? systemDark : false;
    },
    media: query,
    onchange: null,
    addEventListener: (_: string, l: Listener) => {
      if (query.includes("dark")) listeners.push(l);
    },
    removeEventListener: (_: string, l: Listener) => {
      listeners = listeners.filter((x) => x !== l);
    },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof window.matchMedia;
}

function flipSystem(dark: boolean) {
  systemDark = dark;
  rtlAct(() => listeners.forEach((l) => l({ matches: dark })));
}

const S = ru.onboardingShell;

function renderChat(nav?: Parameters<typeof OnboardingChat>[0]["nav"]) {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <OnboardingChat
        variant="funnel"
        initialState={{ ...ONB_START }}
        onDone={vi.fn()}
        {...(nav ? { nav } : {})}
      />
    </LangProvider>,
  );
  return document.querySelector(".onb-chat") as HTMLElement;
}

beforeEach(() => {
  systemDark = false;
  listeners = [];
  localStorage.clear();
  installMatchMedia();
});
afterEach(() => cleanup());

describe("onboarding theme helpers", () => {
  it("defaults to system and resolves by the OS preference", () => {
    expect(parseOnbThemeChoice(null)).toBe("system");
    expect(parseOnbThemeChoice("weird")).toBe("system");
    expect(parseOnbThemeChoice("dark")).toBe("dark");
    expect(resolveOnbTheme("system", true)).toBe("dark");
    expect(resolveOnbTheme("system", false)).toBe("light");
    expect(resolveOnbTheme("light", true)).toBe("light");
  });
});

describe("OnboardingChat theme and panels", () => {
  it("follows the system theme live", () => {
    const root = renderChat();
    expect(root.getAttribute("data-onb-theme")).toBe("light");
    flipSystem(true);
    expect(root.getAttribute("data-onb-theme")).toBe("dark");
    flipSystem(false);
    expect(root.getAttribute("data-onb-theme")).toBe("light");
  });

  it("lets you pick a theme in settings and remembers it", () => {
    const root = renderChat();
    fireEvent.click(screen.getByRole("button", { name: S.settings }));
    const sheet = screen.getByRole("dialog", { name: S.settings });
    const group = within(sheet).getByRole("radiogroup", { name: S.theme });
    expect(within(group).getByRole("radio", { name: S.themeSystem })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(within(group).getByRole("radio", { name: S.themeDark }));
    expect(root.getAttribute("data-onb-theme")).toBe("dark");
    expect(localStorage.getItem(ONB_THEME_KEY)).toBe("dark");
    // Ручной выбор не меняется от системной темы.
    flipSystem(false);
    expect(root.getAttribute("data-onb-theme")).toBe("dark");
    fireEvent.click(within(group).getByRole("radio", { name: S.themeSystem }));
    expect(localStorage.getItem(ONB_THEME_KEY)).toBeNull();
    expect(root.getAttribute("data-onb-theme")).toBe("light");
  });

  it("opens bots panel; without cabinet links items stay inactive", () => {
    renderChat();
    fireEvent.click(screen.getByRole("button", { name: S.menu }));
    const panel = screen.getByRole("dialog", { name: S.menu });
    expect(within(panel).getByText(S.schedule)).toBeInTheDocument();
    expect(within(panel).getAllByText(S.afterOnboarding).length).toBeGreaterThan(0);
    expect(within(panel).queryByRole("button", { name: new RegExp(S.schedule) })).toBeNull();
  });

  it("bots panel links to real cabinet sections when given", () => {
    const onNavigate = vi.fn();
    renderChat({ onNavigate });
    fireEvent.click(screen.getByRole("button", { name: S.menu }));
    const panel = screen.getByRole("dialog", { name: S.menu });
    expect(within(panel).queryByRole("button", { name: new RegExp(S.cuts) })).toBeNull();
    expect(within(panel).queryByText(S.cuts)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(S.schedule) }));
    expect(onNavigate).toHaveBeenCalledWith("calendar");
    expect(screen.queryByRole("dialog", { name: S.menu })).toBeNull();
  });
});
