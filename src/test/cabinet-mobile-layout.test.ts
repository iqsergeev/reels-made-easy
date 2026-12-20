import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("мобильная оболочка кабинета: шапка без нижнего меню", () => {
  const css = readFileSync("src/styles.css", "utf8");
  const sidebar = readFileSync("src/components/cabinet/CabinetSidebar.tsx", "utf8");
  const dock = readFileSync("src/components/cabinet/MobileProductionActionDock.tsx", "utf8");
  const shell = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");

  it("шапка телефона не запирает safe-area внутрь фиксированной высоты h-14", () => {
    expect(sidebar).toContain('data-testid="cabinet-mobile-header"');
    expect(sidebar).toContain("min-h-14");
    expect(sidebar).toContain("pt-[env(safe-area-inset-top)]");
    expect(sidebar).not.toMatch(
      /sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background\/90 px-2 pt-\[env\(safe-area-inset-top\)\]/,
    );
    expect(css).toContain('[data-testid="cabinet-mobile-header"]');
    expect(css).toContain("min-height: calc(3.5rem + env(safe-area-inset-top, 0px))");
    expect(css).toContain("padding-top: env(safe-area-inset-top, 0px)");
  });

  it("пока клавиатура закрыта, оболочка прибита к краям окна без зазора снизу", () => {
    const pin = css.split(':root[data-cabinet]:not([data-keyboard]):not([data-chatdoc]) [data-testid="cabinet-shell"]')[1] ?? "";
    expect(pin).toContain("position: fixed");
    expect(pin).toContain("top: 0");
    expect(pin).toContain("bottom: 0");
    expect(pin).toContain("height: auto");
    expect(css).toMatch(/:root\[data-cabinet\],\s*:root\[data-cabinet\] body \{[\s\S]*?height: 100dvh;/);
    expect(shell).toContain("h-[var(--vvh,100dvh)]");
    expect(shell).toContain("top-[var(--vvt,0px)]");
  });

  it("нижнего меню разделов нет, слот кнопки производства держит safe-area", () => {
    expect(shell).not.toContain("CabinetMobilePrimaryNav");
    expect(shell).not.toContain("cabinet-mobile-primary-nav");
    expect(shell).toContain("<MobileProductionActionDock />");
    expect(dock).toContain('data-testid="mobile-production-action-dock"');
    expect(dock).toContain("empty:hidden");
    expect(dock).toContain("pb-[max(0.5rem,env(safe-area-inset-bottom))]");
    expect(dock).not.toContain("cabinet-mobile-primary-nav");
    expect(css).not.toContain("cabinet-mobile-primary-nav");
  });

  it("прокрутка экрана оставляет место под шапкой и не прячет контент по горизонтали", () => {
    expect(shell).toContain("overflow-x-hidden");
    expect(shell).toContain('data-testid="cabinet-main"');
    expect(shell).toContain("min-h-0 flex-1 overflow-y-auto");
    expect(readFileSync("src/routes/__root.tsx", "utf8")).toContain("user-scalable=no");
    expect(readFileSync("src/routes/__root.tsx", "utf8")).toContain("viewport-fit=cover");
  });
});
