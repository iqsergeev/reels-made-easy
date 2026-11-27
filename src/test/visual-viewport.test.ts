import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shouldResetWindowScroll, viewportVars } from "@/lib/visual-viewport";

describe("bottom bar sits right above the iOS keyboard", () => {
  it("keyboard open: visible height, iOS scroll offset and keyboard height", () => {
    expect(viewportVars(844, { height: 508, offsetTop: 0 })).toEqual({ vvh: 508, vvt: 0, kbh: 336, open: true });
    expect(viewportVars(844, { height: 508, offsetTop: 120 })).toEqual({ vvh: 508, vvt: 120, kbh: 216, open: true });
  });

  it("keyboard closed or a tiny toolbar: back to the full screen, no stuck offset", () => {
    expect(viewportVars(844, { height: 844, offsetTop: 0 })).toEqual({ vvh: 844, vvt: 0, kbh: 0, open: false });
    expect(viewportVars(844, { height: 800, offsetTop: 4 })).toEqual({ vvh: 844, vvt: 0, kbh: 0, open: false });
  });

  it("cabinet shell and composers use the vars, viewport asks Android to resize content", () => {
    expect(readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8")).toContain("h-[var(--vvh,100dvh)]");
    expect(readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8")).toContain("top-[var(--vvt,0px)]");
    expect(readFileSync("src/components/cabinet/OnboardingChat.tsx", "utf8")).toContain("sticky bottom-[var(--kbh,0px)]");
    expect(readFileSync("src/routes/__root.tsx", "utf8")).toContain("interactive-widget=resizes-content");
  });

  it("resets scroll only in the cabinet, so the landing page can scroll on iPhone", () => {
    expect(shouldResetWindowScroll("/", false)).toBe(false);
    expect(shouldResetWindowScroll("/login", false)).toBe(false);
    expect(shouldResetWindowScroll("/signup", false)).toBe(false);
    expect(shouldResetWindowScroll("/cabinet", false)).toBe(true);
    expect(shouldResetWindowScroll("/cabinet/", false)).toBe(true);
    expect(shouldResetWindowScroll("/cabinet/foo", false)).toBe(true);
    expect(shouldResetWindowScroll("/cabinet", true)).toBe(false);
  });
});
