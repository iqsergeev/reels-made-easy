import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Wand2, MessageCircle } from "lucide-react";
import { LangProvider } from "@/lib/i18n";
import {
  BOOT_LOADER_MAX_MS,
  BOOT_LOADER_TIMING,
  bootLoaderShellScript,
  bootPending,
  holdBoot,
  isCabinetPath,
  releaseBoot,
  resetBootGateForTests,
  subscribeBootGate,
} from "@/lib/boot-loader";
import { seedFromShell } from "@/components/cabinet/BootLoader";
import { CabinetSidebar } from "@/components/cabinet/CabinetSidebar";

afterEach(() => {
  cleanup();
  resetBootGateForTests(false);
  window.__bootLoaderShell = undefined;
  document.getElementById("boot-loader")?.remove();
});

describe("boot gate", () => {
  it("holds until the cabinet releases it and hides the HTML loader", () => {
    const el = document.createElement("div");
    el.id = "boot-loader";
    el.className = "boot-loader-visible";
    document.body.appendChild(el);
    const seen: boolean[] = [];
    const off = subscribeBootGate(() => seen.push(bootPending()));
    holdBoot();
    expect(bootPending()).toBe(true);
    releaseBoot();
    expect(bootPending()).toBe(false);
    expect(seen).toEqual([true, false]);
    expect(el.hasAttribute("data-boot-done")).toBe(true);
    expect(el.classList.contains("boot-loader-visible")).toBe(false);
    off();
  });

  it("covers /cabinet and its subroutes only", () => {
    expect(isCabinetPath("/cabinet/settings")).toBe(true);
    expect(isCabinetPath("/cabinetx")).toBe(false);
  });

  it("continues the HTML loader line instead of starting over", () => {
    const seed = seedFromShell({ start: 0, visible: true, index: 2, chars: 5, phase: "typing" }, 900);
    expect(seed).toEqual({ index: 2, chars: 5, phase: "typing", wait: 0 });
    // Оболочка ещё ждала 300 мс: React дожидается только остатка, без мигания.
    const early = seedFromShell({ start: 0, visible: false, index: 0, chars: 0, phase: "delay" }, 120);
    expect(early).toEqual({ index: 0, chars: 0, phase: "delay", wait: BOOT_LOADER_TIMING.showDelayMs - 120 });
    expect(seedFromShell(null, 0)).toBeUndefined();
  });

  it("the HTML loader has a 20 s safety timeout and publishes its progress", () => {
    const script = bootLoaderShellScript("ru");
    expect(BOOT_LOADER_MAX_MS).toBe(20000);
    expect(script).toContain(`setTimeout(done,${BOOT_LOADER_MAX_MS})`);
    expect(script).toContain("window.__bootLoaderShell=info");
    expect(() => new Function(script)).not.toThrow();
  });
});

describe("chat in the menu", () => {
  const items = (onChat: () => void) => [
    { id: "chat", label: "Чат", icon: MessageCircle, active: false, onSelect: onChat },
    { id: "studio", label: "Цех", icon: Wand2, active: true, onSelect: vi.fn() },
  ];

  it("Chat is the first item in the drawer and the logo opens chat", () => {
    const onChat = vi.fn();
    const onBrand = vi.fn();
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items(onChat)} onBrand={onBrand} />
      </LangProvider>,
    );
    expect(screen.queryByTestId("brand-header")).toBeNull();
    fireEvent.click(screen.getByTestId("brand-sidebar"));
    expect(onBrand).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("drawer-open"));
    const drawer = screen.getByTestId("cabinet-drawer");
    const first = drawer.querySelector("nav button");
    expect(first?.getAttribute("data-nav")).toBe("chat");
    fireEvent.click(screen.getByTestId("brand-drawer"));
    expect(onBrand).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("cabinet-drawer")).toBeNull();
    expect(screen.getByTestId("cabinet-sidebar").querySelector("nav button")?.getAttribute("data-nav")).toBe("chat");
    fireEvent.click(screen.getByTestId("brand-sidebar"));
    expect(onBrand).toHaveBeenCalledTimes(3);
  });

  it("without a handler the logo is plain text", () => {
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <CabinetSidebar items={items(vi.fn())} />
      </LangProvider>,
    );
    expect(screen.queryByTestId("brand-header")).toBeNull();
  });
});
