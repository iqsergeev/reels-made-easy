import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import { ModulesSection } from "@/components/cabinet/ModulesList";
import { parseCabinetSection } from "@/lib/cabinet-section";
import { resolveChatSectionId } from "@/lib/cabinet-chat-links";

vi.mock("@/lib/modules.functions", () => ({
  getModuleKeys: vi.fn(async () => ({ keys: { heygen: { connected: false, mask: null }, elevenlabs: { connected: false, mask: null } }, canGenerate: false })),
  saveModuleKeyFn: vi.fn(async () => ({ ok: true, mask: "••••cdef" })),
  removeModuleKeyFn: vi.fn(async () => ({ ok: true })),
  listHeygenAvatarsFn: vi.fn(async () => ({ ok: true, items: [], next: null })),
  listHeygenVoicesFn: vi.fn(async () => ({ ok: true, items: [], next: null })),
  listElevenVoicesFn: vi.fn(async () => ({ ok: true, items: [], next: null })),
  uploadAvatarFileFn: vi.fn(),
  createAvatarVideoFn: vi.fn(),
}));
vi.mock("@/lib/content.functions", () => ({ listGeneratedContent: vi.fn(async () => ({ ok: true, items: [], live: true })) }));

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const NAMES = ["Автопостинг", "ElevenLabs", "HeyGen"];

describe("раздел «Модули»", () => {
  it("закрывает создание аватара и озвучку, включая прямой адрес, но оставляет подключение соцсетей", () => {
    window.history.replaceState(null, "", "/?section=modules&module=heygen");
    render(<LangProvider initialLang="ru" initialSource="saved"><ModulesSection legacyAccess={false} /></LangProvider>);
    expect(screen.queryByTestId("module-screen-heygen")).not.toBeInTheDocument();
    for (const id of ["heygen", "elevenlabs"]) {
      expect(screen.getByTestId("module-connect-" + id)).toBeDisabled();
      expect(screen.getByTestId("module-connect-" + id)).toHaveTextContent("Чуть позже");
    }
    expect(screen.getByText("Автопостинг")).toBeInTheDocument();
  });

  it("?section=modules и ссылка из чата открывают отдельный раздел «Модули»", () => {
    expect(parseCabinetSection("?section=modules")).toBe("modules");
    expect(resolveChatSectionId("modules")).toBe("modules");
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(cabinet).toContain("<ModulesSection legacyAccess={legacyProductionAccess} />");
    expect(cabinet).toContain('screen === "modules"');
    expect(cabinet).not.toContain('params.get("section") === "modules"');
    expect(cabinet).not.toContain('setSettingsFocus("modules")');
  });

  it("раздел «Модули» показывает три модуля: Zernio подключается, HeyGen и ElevenLabs - своим ключом", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ModulesSection />
      </LangProvider>,
    );
    const root = screen.getByTestId("modules-section");
    const cards = within(root).getAllByTestId(/^module-card-/);
    expect(cards).toHaveLength(3);
    expect(cards.map((c) => c.getAttribute("data-module"))).toEqual(["zernio", "elevenlabs", "heygen"]);
    for (const name of NAMES) expect(within(root).getByText(name)).toBeInTheDocument();
    expect(within(root).queryByText("Скоро")).toBeNull();
    expect(within(root).getByTestId("zernio-connect-account")).toBeEnabled();
    expect(within(root).getAllByText("Оплата сервиса отдельно")).toHaveLength(2);
    await waitFor(() => expect(screen.getByTestId("module-status-heygen")).toHaveTextContent("Не подключено"));
    expect(screen.getByTestId("module-status-elevenlabs")).toHaveTextContent("Не подключено");
    expect(screen.getByTestId("module-connect-heygen")).toHaveTextContent("Добавить ключ");
  });

  it("«Добавить ключ» у HeyGen ведёт на экран подключения, «Модули» - назад", async () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ModulesSection />
      </LangProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("module-connect-heygen")).toBeEnabled());
    fireEvent.click(screen.getByTestId("module-connect-heygen"));
    expect(screen.getByTestId("module-screen-heygen")).toBeInTheDocument();
    expect(window.location.search).toContain("module=heygen");
    expect(screen.getByTestId("module-connect-input")).toHaveAttribute("type", "password");
    expect(screen.queryByTestId("avatar-studio")).toBeNull();
    expect(screen.getByTestId("module-screen-heygen").textContent).not.toContain("—");
    fireEvent.click(screen.getByTestId("module-back"));
    expect(screen.getByTestId("modules-section")).toBeInTheDocument();
  });

  it("тексты без длинного тире", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <ModulesSection />
      </LangProvider>,
    );
    expect(screen.getByTestId("modules-section").textContent).not.toContain("—");
  });

  it("пункт «Модули» есть в боковой панели, но не в меню профиля, в окне «Мой аккаунт» блока «Модули» нет", () => {
    const cabinet = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    const start = cabinet.indexOf("const sidebarItems: SidebarItem[] = [");
    const end = cabinet.indexOf("const navItems: SidebarItem[] = sidebarItems;");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const sidebar = cabinet.slice(start, end);
    expect(sidebar).toContain('id: "modules"');
    expect(sidebar).toContain('id: "mcp"');
    expect(cabinet).not.toContain("onModules={openModulesSection}");
    const profile = readFileSync("src/components/cabinet/ProfileMenu.tsx", "utf8");
    expect(profile).not.toContain('data-testid="profile-menu-modules"');
    const settings = readFileSync("src/components/cabinet/CabinetSettingsSheet.tsx", "utf8");
    expect(settings).not.toContain("ModulesList");
    expect(settings).not.toContain("<ModulesSection />");
    expect(settings).not.toContain("data-testid=\"settings-modules\"");
  });
});
