import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Clapperboard } from "lucide-react";
import { CabinetSidebar } from "@/components/cabinet/CabinetSidebar";
import { LangProvider } from "@/lib/i18n";

afterEach(cleanup);

describe("мобильный кабинет без нижнего меню", () => {
  it("разделы и новый чат OKI открываются из меню слева сверху", () => {
    const onProduction = vi.fn();
    const onNewChat = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar
          items={[
            { id: "production", label: "Контент-завод", icon: Clapperboard, active: false, onSelect: onProduction },
          ]}
          onNewChat={onNewChat}
        />
      </LangProvider>,
    );
    expect(screen.queryByTestId("cabinet-mobile-primary-nav")).toBeNull();
    expect(screen.queryByTestId("profile-avatar-header")).toBeNull();
    fireEvent.click(screen.getByTestId("drawer-open"));
    const drawer = screen.getByTestId("cabinet-drawer");
    fireEvent.click(drawer.querySelector("[data-nav='production']")!);
    expect(onProduction).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("drawer-open"));
    fireEvent.click(within(screen.getByTestId("cabinet-drawer")).getByTestId("sidebar-new-chat"));
    expect(onNewChat).toHaveBeenCalledTimes(1);
  });

  it("кабинет не рисует нижнее меню и круглый аватар в шапке", () => {
    const source = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(source).not.toContain("CabinetMobilePrimaryNav");
    expect(source).not.toContain("cabinet-mobile-primary-nav");
    expect(source).not.toContain('variant="avatar"');
    expect(source).not.toContain("profile-avatar-header");
    expect(source).toContain("<MobileProductionActionDock />");
    expect(source).toContain("onNewChat=");
    expect(readFileSync("src/components/cabinet/CabinetSidebar.tsx", "utf8")).toContain('data-testid="drawer-open"');
  });

  it("на телефоне «Видео с нейросетями» прячет кнопку «Новый чат»", () => {
    const video = readFileSync("src/components/cabinet/VideoStudio.tsx", "utf8");
    expect(video).toContain('data-testid="video-new-chat"');
    expect(video).toContain("max-lg:hidden");
    expect(video).toMatch(/max-lg:hidden[\s\S]*data-testid="video-new-chat"/);
  });
});
