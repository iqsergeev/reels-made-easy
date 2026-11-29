import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const saveLocale = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/auth", () => ({
  currentEmail: vi.fn(async () => "iqsergeev+menu1@gmail.com"),
  signOut: vi.fn(),
  saveLocale: (l: string) => saveLocale(l),
}));

import { ProfileMenu, profileInitial, profileName } from "@/components/cabinet/ProfileMenu";
import { LangProvider } from "@/lib/i18n";

afterEach(() => {
  cleanup();
  localStorage.clear();
  saveLocale.mockReset();
});

function wrap(props: Partial<React.ComponentProps<typeof ProfileMenu>> = {}) {
  const fns = { onAccount: vi.fn(), onBilling: vi.fn(), onPartner: vi.fn() };
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ProfileMenu {...fns} {...props} />
    </LangProvider>,
  );
  return fns;
}

async function open() {
  const trigger = screen.getByTestId("profile-menu-trigger");
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
  return screen.findByTestId("profile-menu");
}

describe("profile name", () => {
  it("takes the part before @ and +tag in caps", () => {
    expect(profileName("iqsergeev+menu1@gmail.com")).toBe("IQSERGEEV");
    expect(profileInitial("anna@x.ru")).toBe("A");
    expect(profileInitial(null)).toBe("-");
  });
});

describe("ProfileMenu", () => {
  it("shows avatar letter, name in caps and grey email in the block", async () => {
    wrap();
    expect(await screen.findByText("IQSERGEEV")).toBeTruthy();
    expect(screen.getByText("iqsergeev+menu1@gmail.com")).toBeTruthy();
    expect(screen.getByTestId("profile-menu-trigger").textContent).toContain("I");
  });

  it("lists the agreed items in order and opens sections", async () => {
    const fns = wrap();
    await open();
    const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
    expect(items).toEqual(["Мой аккаунт", "Оплата и подписка", "Партнерская программа", "Язык", "Поддержка", "Выйти"]);
    fireEvent.click(screen.getByTestId("profile-menu-billing"));
    expect(fns.onBilling).toHaveBeenCalledTimes(1);
  });

  it("«Мой аккаунт» opens the old settings", async () => {
    const fns = wrap();
    await open();
    fireEvent.click(screen.getByTestId("profile-menu-account"));
    expect(fns.onAccount).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape", async () => {
    wrap();
    await open();
    fireEvent.keyDown(screen.getByTestId("profile-menu"), { key: "Escape" });
    expect(screen.queryByTestId("profile-menu")).toBeNull();
  });

  it("locked: billing and partner are disabled, account, language, support and sign out stay", async () => {
    const fns = wrap({ locked: true });
    await open();
    expect(screen.getByTestId("profile-menu-billing").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByTestId("profile-menu-partner").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByTestId("profile-menu-account").getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByTestId("profile-menu-signout").getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(screen.getByTestId("profile-menu-billing"));
    expect(fns.onBilling).not.toHaveBeenCalled();
  });

  it("on narrow screens the language list opens inline, no side flyout", async () => {
    const mm = vi.fn((q: string) => ({
      matches: true, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    vi.stubGlobal("matchMedia", mm);
    window.matchMedia = mm as unknown as typeof window.matchMedia;
    wrap();
    await open();
    expect(screen.queryByTestId("profile-menu-language-list")).toBeNull();
    fireEvent.click(screen.getByTestId("profile-menu-language"));
    expect(await screen.findByTestId("profile-menu-language-list")).toBeTruthy();
    expect(screen.getByTestId("profile-menu")).toBeTruthy();
    fireEvent.click(screen.getByTestId("profile-menu-lang-en"));
    expect(saveLocale).toHaveBeenCalledWith("en");
    vi.unstubAllGlobals();
  });

  it("locked with a chat route: billing and partner show a lock and lead to the chat", async () => {
    const onLocked = vi.fn();
    const fns = wrap({ locked: true, onLocked });
    await open();
    expect(screen.getByTestId("profile-menu-billing-lock")).toBeTruthy();
    expect(screen.getByTestId("profile-menu-partner-lock")).toBeTruthy();
    expect(screen.getByTestId("profile-menu-partner").getAttribute("title")).toMatch(/Откроется после распаковки|Opens after the unpacking/);
    fireEvent.click(screen.getByTestId("profile-menu-partner"));
    expect(onLocked).toHaveBeenCalledTimes(1);
    expect(fns.onPartner).not.toHaveBeenCalled();
    expect(fns.onBilling).not.toHaveBeenCalled();
  });

  it("narrow: «Поддержка» opens inline with chat, documents and «О программе · vX»", async () => {
    const mm = vi.fn((q: string) => ({
      matches: true, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    window.matchMedia = mm as unknown as typeof window.matchMedia;
    const onChangelog = vi.fn();
    wrap({ onChangelog });
    await open();
    expect(screen.queryByTestId("profile-menu-support-list")).toBeNull();
    fireEvent.click(screen.getByTestId("profile-menu-support"));
    expect(await screen.findByTestId("profile-menu-support-list")).toBeTruthy();
    expect(screen.getByTestId("profile-menu-support-chat").getAttribute("href")).toMatch(/^https:\/\/t\.me\//);
    expect(screen.getByTestId("profile-menu-about").textContent).toMatch(/ · v1\.\d+$/);
    fireEvent.click(screen.getByTestId("profile-menu-documents"));
    expect(screen.getByTestId("profile-menu-offer").getAttribute("href")).toBe("/oferta");
    expect(screen.getByTestId("profile-menu-privacy").getAttribute("href")).toBe("/privacy");
    fireEvent.click(screen.getByTestId("profile-menu-about"));
    expect(onChangelog).toHaveBeenCalledTimes(1);
  });
});
