import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawerScrollTarget } from "@/components/cabinet/CabinetSidebar";

describe("cabinet sidebar stays put while scrolling the menu", () => {
  const src = readFileSync("src/components/cabinet/CabinetSidebar.tsx", "utf8");

  it("sizes the desktop sidebar to the cabinet shell, not 100dvh or sticky", () => {
    expect(src).toMatch(/hidden h-full min-h-0 shrink-0 flex-col/);
    expect(src).not.toMatch(/sticky top-0 z-40 hidden h-dvh/);
    expect(src).not.toMatch(/\bh-dvh\b/);
  });

  it("pins the phone drawer to the visible viewport, not the tall cabinet shell", () => {
    expect(src).toContain('className="fixed left-0 top-0 z-[90] h-[100svh] w-full lg:hidden"');
    expect(src).not.toContain('className="absolute inset-0 z-[90] lg:hidden"');
    expect(src).not.toMatch(/h-\[100dvh\]/);
  });

  it("does not scroll the page when focusing the drawer or the menu button", () => {
    expect(src).toContain("dialogRef.current?.focus({ preventScroll: true })");
    expect(src).toContain("openRef.current?.focus({ preventScroll: true })");
  });

  it("pins window scroll while the drawer is open and restores it on close", () => {
    expect(src).toContain("drawerScrollTarget(chatDoc, savedX, savedY)");
    expect(src).toContain("window.addEventListener(\"scroll\", pin)");
  });

  it("keeps overscroll and scroll anchoring from moving the menu list", () => {
    expect(src).toContain(
      'className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [overflow-anchor:none] [scrollbar-gutter:stable]"',
    );
    expect(src).toContain(
      'className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]"',
    );
  });
});

describe("drawerScrollTarget", () => {
  it("freezes the current scroll in the phone chat and resets it elsewhere", () => {
    expect(drawerScrollTarget(true, 0, 820)).toEqual({ x: 0, y: 820 });
    expect(drawerScrollTarget(false, 0, 820)).toEqual({ x: 0, y: 0 });
  });
});
