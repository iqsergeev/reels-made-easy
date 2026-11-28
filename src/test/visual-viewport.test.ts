import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shouldBlockTouchMove, shouldResetWindowScroll, viewportVars } from "@/lib/visual-viewport";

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

  it("cabinet shell is fixed to the layout viewport and the page itself never scrolls", () => {
    const shell = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
    expect(shell).toContain('className="fixed inset-x-0 top-[var(--vvt,0px)]');
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/:root\[data-cabinet\],\s*:root\[data-cabinet\] body \{\s*overflow: hidden;\s*overscroll-behavior: none;/);
    const hook = readFileSync("src/lib/visual-viewport.ts", "utf8");
    expect(hook).toContain('removeAttribute("data-cabinet")');
    expect(readFileSync("src/routes/__root.tsx", "utf8")).toContain("useVisualViewportVars(useRouterState");
  });

  describe("touch drag while the keyboard is open", () => {
    const feed = () => {
      document.body.innerHTML =
        '<div id="feed" style="overflow-y:auto"><p id="msg">x</p></div><header id="head">h</header><textarea id="ta"></textarea>';
      const f = document.getElementById("feed") as HTMLElement;
      Object.defineProperty(f, "scrollHeight", { configurable: true, value: 1000 });
      Object.defineProperty(f, "clientHeight", { configurable: true, value: 400 });
      return f;
    };

    it("blocks vertical drags on the header, leaves the feed and the text field alone", () => {
      const f = feed();
      f.scrollTop = 200;
      expect(shouldBlockTouchMove(document.getElementById("head"), 0, 80)).toBe(true);
      expect(shouldBlockTouchMove(document.getElementById("msg"), 0, 80)).toBe(false);
      expect(shouldBlockTouchMove(document.getElementById("msg"), 0, -80)).toBe(false);
      expect(shouldBlockTouchMove(document.getElementById("ta"), 0, 80)).toBe(false);
    });

    it("blocks a drag that would scroll past the edge of the feed, ignores sideways swipes", () => {
      const f = feed();
      f.scrollTop = 0;
      expect(shouldBlockTouchMove(document.getElementById("msg"), 0, 80)).toBe(true);
      f.scrollTop = 600;
      expect(shouldBlockTouchMove(document.getElementById("msg"), 0, -80)).toBe(true);
      expect(shouldBlockTouchMove(document.getElementById("head"), 90, 10)).toBe(false);
    });
  });
});
