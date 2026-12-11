import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { SettingsModulesBlock } from "@/components/cabinet/ModulesList";
import { parseCabinetSection } from "@/lib/cabinet-section";
import { resolveChatSectionId } from "@/lib/cabinet-chat-links";

afterEach(cleanup);

const NAMES = ["Zernio", "ElevenLabs", "HeyGen"];

describe("«Модули» в окне «Мой аккаунт»", () => {
  it("старый ?section=modules и ссылка из чата ведут в блок «Модули» окна «Мой аккаунт», отдельного раздела нет", () => {
    expect(parseCabinetSection("?section=modules")).toBe("modules");
    expect(resolveChatSectionId("modules")).toBe("modules");
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cabinet).not.toContain("ModulesSection");
    expect(cabinet).not.toContain('screen === "modules"');
    expect(cabinet).not.toContain('go("modules")');
    expect(cabinet).toContain('params.get("section") === "modules"');
    expect(cabinet).toContain('setSettingsFocus("modules")');
  });

  it("блок «Модули» показывает три модуля: Zernio подключается, ElevenLabs и HeyGen - «Скоро»", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <SettingsModulesBlock />
      </LangProvider>,
    );
    expect(screen.queryByTestId("modules-section")).toBeNull();
    const settings = screen.getByTestId("settings-modules");
    for (const root of [settings]) {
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
        <SettingsModulesBlock />
      </LangProvider>,
    );
    expect(screen.getByTestId("settings-modules").textContent).not.toContain("—");
  });

  it("в меню кабинета нет пункта «Модули», в настройках блок «Модули» остаётся", () => {
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const start = cabinet.indexOf("const sidebarItems: SidebarItem[] = [");
    const end = cabinet.indexOf("const navItems: SidebarItem[] = sidebarItems;");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const sidebar = cabinet.slice(start, end);
    expect(sidebar).not.toContain('id: "modules"');
    expect(sidebar).toContain('id: "mcp"');
    const settings = readFileSync("src/components/cabinet/CabinetSettingsSheet.tsx", "utf8");
    expect(settings).toContain("<SettingsModulesBlock />");
  });
});
