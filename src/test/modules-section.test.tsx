import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { ModulesSection } from "@/components/cabinet/ModulesList";
import { parseCabinetSection } from "@/lib/cabinet-section";
import { resolveChatSectionId } from "@/lib/cabinet-chat-links";

afterEach(cleanup);

const NAMES = ["Zernio", "ElevenLabs", "HeyGen"];

describe("раздел «Модули»", () => {
  it("?section=modules и ссылка из чата открывают отдельный раздел «Модули»", () => {
    expect(parseCabinetSection("?section=modules")).toBe("modules");
    expect(resolveChatSectionId("modules")).toBe("modules");
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cabinet).toContain("<ModulesSection />");
    expect(cabinet).toContain('screen === "modules"');
    expect(cabinet).not.toContain('params.get("section") === "modules"');
    expect(cabinet).not.toContain('setSettingsFocus("modules")');
  });

  it("раздел «Модули» показывает три модуля: Zernio подключается, ElevenLabs и HeyGen - «Скоро»", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ModulesSection />
      </LangProvider>,
    );
    const section = screen.getByTestId("modules-section");
    for (const root of [section]) {
      const cards = within(root).getAllByTestId(/^module-card-/);
      expect(cards).toHaveLength(3);
      expect(cards.map((c) => c.getAttribute("data-module"))).toEqual([
        "zernio",
        "elevenlabs",
        "heygen",
      ]);
      for (const name of NAMES) expect(within(root).getByText(name)).toBeInTheDocument();
      expect(within(root).getAllByText("Скоро")).toHaveLength(2);
      expect(within(root).getByTestId("zernio-connect-account")).toBeEnabled();
      expect(within(root).getAllByText("Оплата сервиса отдельно")).toHaveLength(2);
      for (const input of within(root).getAllByPlaceholderText("Вставь сюда свой ключ"))
        expect(input).toBeDisabled();
      for (const btn of within(root).getAllByRole("button", { name: "Подключить" }))
        expect(btn).toBeDisabled();
    }
  });

  it("тексты без длинного тире", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ModulesSection />
      </LangProvider>,
    );
    expect(screen.getByTestId("modules-section").textContent).not.toContain("—");
  });

  it("пункт «Модули» есть в боковой панели и в меню профиля, в окне «Мой аккаунт» блока «Модули» нет", () => {
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const start = cabinet.indexOf("const sidebarItems: SidebarItem[] = [");
    const end = cabinet.indexOf("const navItems: SidebarItem[] = sidebarItems;");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const sidebar = cabinet.slice(start, end);
    expect(sidebar).toContain('id: "modules"');
    expect(sidebar).toContain('id: "mcp"');
    expect(cabinet).toContain("onModules={openModulesSection}");
    const profile = readFileSync("src/components/cabinet/ProfileMenu.tsx", "utf8");
    expect(profile).toContain('data-testid="profile-menu-modules"');
    const settings = readFileSync("src/components/cabinet/CabinetSettingsSheet.tsx", "utf8");
    expect(settings).not.toContain("ModulesList");
    expect(settings).not.toContain("<ModulesSection />");
    expect(settings).not.toContain("data-testid=\"settings-modules\"");
  });
});
