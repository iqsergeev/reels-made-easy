import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("cabinet sidebar stays put while scrolling the menu", () => {
  const src = readFileSync("src/components/cabinet/CabinetSidebar.tsx", "utf8");

  it("sizes the desktop sidebar to the cabinet shell, not 100dvh or sticky", () => {
    expect(src).toMatch(/hidden h-full min-h-0 shrink-0 flex-col/);
    expect(src).not.toMatch(/sticky top-0 z-40 hidden h-dvh/);
    expect(src).not.toMatch(/\bh-dvh\b/);
  });

  it("pins the phone drawer to the shell instead of the visual viewport", () => {
    expect(src).toMatch(/className="absolute inset-0 z-\[90\] lg:hidden"/);
    expect(src).not.toMatch(/className="fixed inset-0 z-\[90\] lg:hidden"/);
  });

  it("does not scroll the page when focusing the drawer or the menu button", () => {
    expect(src).toContain("dialogRef.current?.focus({ preventScroll: true })");
    expect(src).toContain("openRef.current?.focus({ preventScroll: true })");
  });

  it("keeps overscroll and scroll anchoring from moving the menu list", () => {
    expect(src).toContain(
      'className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [overflow-anchor:none]"',
    );
    expect(src).toContain(
      'className="min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-anchor:none]"',
    );
  });
});
