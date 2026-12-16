import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CabinetMobilePrimaryNav } from "@/components/cabinet/CabinetMobilePrimaryNav";
import { mobilePrimaryDestination } from "@/components/cabinet/mobile-primary-destination";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

describe("мобильное нижнее меню кабинета", () => {
  it("три пункта по порядку, уже открытый OKI не сбрасывается", () => {
    const onOpen = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetMobilePrimaryNav current="oki" onOpen={onOpen} />
      </LangProvider>,
    );
    const nav = screen.getByRole("navigation", { name: "Основные разделы" });
    const buttons = within(nav).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Мой контент",
      "OKI",
      "Производство",
    ]);
    const active = within(nav).getByRole("button", { name: "OKI" });
    expect(active).toHaveAttribute("aria-current", "page");
    fireEvent.click(active);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(within(nav).getByRole("button", { name: "Мой контент" }));
    fireEvent.click(within(nav).getByRole("button", { name: "Производство" }));
    expect(onOpen.mock.calls).toEqual([["content"], ["production"]]);
    expect(within(nav).queryByRole("button", { name: "Медиаплан" })).not.toBeInTheDocument();
    expect(nav).toHaveClass("lg:hidden", "shrink-0");
  });

  it("различает медиаплан и библиотеку даже при общей исходной странице", () => {
    expect(mobilePrimaryDestination("calendar", "calendar")).toBeNull();
    expect(mobilePrimaryDestination("calendar", "ready")).toBe("content");
    expect(mobilePrimaryDestination("calendar", "archive")).toBe("content");
    expect(mobilePrimaryDestination("start", "calendar")).toBe("production");
    expect(mobilePrimaryDestination("queued", "calendar")).toBe("production");
    expect(mobilePrimaryDestination("chat", "calendar")).toBe("oki");
    expect(mobilePrimaryDestination("onboard", "ready")).toBeNull();
    expect(mobilePrimaryDestination("analysis", "ready")).toBeNull();
  });

  it("использует существующие переходы кабинета и не создаёт чат", () => {
    const source = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const start = source.indexOf("<CabinetMobilePrimaryNav");
    const binding = source.slice(start, source.indexOf("/>", start));
    expect(binding).toContain('pickContentTab("all")');
    expect(binding).toContain("openProduction()");
    expect(binding).toMatch(/setFocusNewChatOnMount\(false\);\s*openChat\(\);/);
    expect(binding).not.toMatch(
      /createOkiConversation|startOkiConversation|go\("calendar",\s*"calendar"\)/,
    );
    const openChat = source.slice(
      source.indexOf("const openChat ="),
      source.indexOf("const inWorkCount"),
    );
    expect(openChat).toContain('go("chat")');
    expect(openChat).not.toMatch(/requestNewChat|notifyOkiConversationChanged/);
  });
});
