import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const saveLocale = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));
vi.mock("@/lib/auth", () => ({
  currentEmail: vi.fn(async () => "xreels-qa+menu1@example.test"),
  signOut: vi.fn(),
  saveLocale: (l: string) => saveLocale(l),
}));

import { readFileSync } from "node:fs";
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
    expect(profileName("xreels-qa+menu1@example.test")).toBe("XREELS-QA");
    expect(profileInitial("alpha@example.test")).toBe("A");
    expect(profileInitial(null)).toBe("-");
  });
});

describe("ProfileMenu", () => {
  it("shows avatar letter, name in caps and grey email in the block", async () => {
    wrap();
    expect(await screen.findByText("XREELS-QA")).toBeTruthy();
    expect(screen.getByText("xreels-qa+menu1@example.test")).toBeTruthy();
    expect(screen.getByTestId("profile-menu-trigger").textContent).toContain("X");
  });

  it("lists the agreed items in order and opens sections", async () => {
    const fns = wrap();
    await open();
    const items = screen
      .getAllByRole("menuitem")
      .filter((i) => i.getAttribute("data-testid") !== "profile-menu-header")
      .map((i) => i.textContent);
    expect(items).toEqual(["Мой аккаунт", "Оплата и подписка", "Партнерская программа", "Поддержка", "Выйти"]);
    fireEvent.click(screen.getByTestId("profile-menu-billing"));
    expect(fns.onBilling).toHaveBeenCalledTimes(1);
  });

  it("«Мой аккаунт» opens the old settings", async () => {
    const fns = wrap();
    await open();
    fireEvent.click(screen.getByTestId("profile-menu-account"));
    expect(fns.onAccount).toHaveBeenCalledTimes(1);
  });

  it("клик по аватару с именем в шапке меню открывает «Мой аккаунт»", async () => {
    const fns = wrap();
    await open();
    fireEvent.click(screen.getByTestId("profile-menu-header"));
    expect(fns.onAccount).toHaveBeenCalledTimes(1);
  });

  it("variant avatar: только круглый аватар, нажатие открывает то же меню", async () => {
    const fns = wrap({ variant: "avatar" });
    const trigger = screen.getByTestId("profile-avatar-header");
    expect(screen.queryByTestId("profile-menu-trigger")).toBeNull();
    await waitFor(() => expect(trigger.textContent).toBe("X"));
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "Enter" });
    await screen.findByTestId("profile-menu");
    fireEvent.click(screen.getByTestId("profile-menu-billing"));
    expect(fns.onBilling).toHaveBeenCalledTimes(1);
  });

  it("closes on Escape", async () => {
    wrap();
    await open();
    fireEvent.keyDown(screen.getByTestId("profile-menu"), { key: "Escape" });
    expect(screen.queryByTestId("profile-menu")).toBeNull();
  });

  it("locked: billing and partner are disabled, account, support and sign out stay", async () => {
    const fns = wrap({ locked: true });
    await open();
    expect(screen.getByTestId("profile-menu-billing").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByTestId("profile-menu-partner").getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByTestId("profile-menu-account").getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByTestId("profile-menu-signout").getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(screen.getByTestId("profile-menu-billing"));
    expect(fns.onBilling).not.toHaveBeenCalled();
  });

  it("has no language item: language lives in «Мой аккаунт»", async () => {
    wrap();
    await open();
    expect(screen.queryByTestId("profile-menu-language")).toBeNull();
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
    expect(screen.getByTestId("profile-menu-support-chat")).toHaveAttribute("href", "https://t.me/xreels_one_support");
    // Номер версии подгружается отдельно (список изменений не в первом чанке кабинета).
    await waitFor(() => expect(screen.getByTestId("profile-menu-about").textContent).toMatch(/ · v1\.\d+$/));
    fireEvent.click(screen.getByTestId("profile-menu-documents"));
    expect(screen.getByTestId("profile-menu-offer").getAttribute("href")).toBe("/oferta");
    expect(screen.getByTestId("profile-menu-privacy").getAttribute("href")).toBe("/privacy");
    fireEvent.click(screen.getByTestId("profile-menu-about"));
    expect(onChangelog).toHaveBeenCalledTimes(1);
  });
});

describe("ProfileMenu does not lock page scroll", () => {
  const src = readFileSync("src/components/cabinet/ProfileMenu.tsx", "utf8");

  it("opens without a modal scroll lock and focuses without shifting the page", () => {
    expect(src).toMatch(/<DropdownMenu modal=\{false\}[ >]/);
    expect(src).toContain("onCloseAutoFocus");
    expect(src).toContain("event.preventDefault()");
  });
});

describe("ProfileMenu on touch WebKit (1.469)", () => {
  it("focus moving to the avatar trigger does not close the open menu", async () => {
    wrap();
    const menu = await open();
    const trigger = screen.getByTestId("profile-menu-trigger");
    // WebKit touch: compat mousedown moves focus to the trigger right after the menu opened.
    fireEvent.focusIn(trigger);
    trigger.focus();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId("profile-menu")).toBe(menu);
  });

  it("focus moving to some other outside element still closes it", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <button data-testid="elsewhere">x</button>
        <ProfileMenu onAccount={vi.fn()} onBilling={vi.fn()} onPartner={vi.fn()} />
      </LangProvider>,
    );
    await open();
    const other = screen.getByTestId("elsewhere");
    other.focus();
    await waitFor(() => expect(screen.queryByTestId("profile-menu")).toBeNull());
  });

  it("Escape closes it", async () => {
    wrap();
    const menu = await open();
    fireEvent.keyDown(menu, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("profile-menu")).toBeNull());
  });
});
