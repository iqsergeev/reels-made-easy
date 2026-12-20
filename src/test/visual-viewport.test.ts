import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isChatDoc, readVvDebug, readVvMode, shellShift, shouldBlockTouchMove, shouldResetWindowScroll, viewportVars } from "@/lib/visual-viewport";

describe("bottom bar sits right above the iOS keyboard", () => {
  it("keyboard open: visible height, iOS scroll offset and keyboard height", () => {
    expect(viewportVars(844, { height: 508, offsetTop: 0 })).toEqual({ vvh: 508, vvt: 0, kbh: 336, open: true });
    expect(viewportVars(844, { height: 508, offsetTop: 120 })).toEqual({ vvh: 508, vvt: 120, kbh: 216, open: true });
  });

  it("iOS panned the visual viewport by the whole keyboard: still open, not full screen", () => {
    expect(viewportVars(932, { height: 552, offsetTop: 380 })).toEqual({ vvh: 552, vvt: 380, kbh: 0, open: true });
    expect(viewportVars(932, { height: 552, offsetTop: 380 }, false).open).toBe(false);
  });

  it("keyboard closed or a tiny toolbar: back to the full screen, no stuck offset", () => {
    expect(viewportVars(844, { height: 844, offsetTop: 0 })).toEqual({ vvh: 844, vvt: 0, kbh: 0, open: false });
    expect(viewportVars(844, { height: 836, offsetTop: 0 })).toEqual({ vvh: 844, vvt: 0, kbh: 0, open: false });
    expect(viewportVars(844, { height: 800, offsetTop: 4 }, false)).toEqual({ vvh: 844, vvt: 0, kbh: 0, open: false });
  });

  it("while the chat field is focused, the shell follows the keyboard from the first pixels", () => {
    expect(viewportVars(844, { height: 800, offsetTop: 0 }).open).toBe(true);
    expect(viewportVars(844, { height: 800, offsetTop: 0 })).toEqual({ vvh: 800, vvt: 0, kbh: 44, open: true });
    expect(viewportVars(844, { height: 800, offsetTop: 4 }, false).open).toBe(false);
  });

  it("cabinet shell and composers use the vars, viewport asks Android to resize content", () => {
    expect(readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8")).toContain("h-[var(--vvh,100dvh)]");
    expect(readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8")).toContain("top-[var(--vvt,0px)]");
    // Помощник (1.169): поле ввода - внизу колонки во весь экран, лента прокручивается отдельно.
    expect(readFileSync("src/components/cabinet/AssistantChat.tsx", "utf8")).toContain("min-h-0 flex-1");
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
    expect(shell).toContain('className="absolute inset-x-0 top-[var(--vvt,0px)]');
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/:root\[data-cabinet\],\s*:root\[data-cabinet\] body \{\s*overflow: hidden;\s*overscroll-behavior: none;/);
    expect(css).toContain("overflow-x: hidden");
    expect(readFileSync("src/routes/__root.tsx", "utf8")).toContain("user-scalable=no");
    expect(readFileSync("src/routes/__root.tsx", "utf8")).toContain("maximum-scale=1");
    expect(css).toContain(':root[data-cabinet]:not([data-keyboard]):not([data-chatdoc]) [data-testid="cabinet-shell"]');
    expect(css).toMatch(/position: fixed;\s*top: 0;\s*right: 0;\s*bottom: 0;\s*left: 0;/);
    const hook = readFileSync("src/lib/visual-viewport.ts", "utf8");
    expect(hook).toContain('removeAttribute("data-cabinet")');
    expect(readFileSync("src/routes/__root.tsx", "utf8")).toContain("useVisualViewportVars(pathname)");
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

  describe("shell offset while the keyboard is open", () => {
    it("page mode follows the visual viewport in document coordinates, so it never shifts twice", () => {
      // iOS отдал сдвиг прокрутке окна: offsetTop 0, scrollY 300.
      expect(shellShift("page", true, 0, 300)).toBe(300);
      // iOS отдал сдвиг visual viewport: offsetTop 300, scrollY 0.
      expect(shellShift("page", true, 300, 300)).toBe(300);
      expect(shellShift("page", false, 300, 300)).toBe(0);
      expect(shellShift("fixed", true, 120, 400)).toBe(120);
      expect(shellShift("fixed0", true, 120, 400)).toBe(0);
    });

    it("mode and debug badge come from ?vvmode / ?vvdebug and are remembered", () => {
      localStorage.clear();
      window.history.replaceState(null, "", "/cabinet");
      expect(readVvMode()).toBe("page");
      expect(readVvDebug()).toBe(false);
      window.history.replaceState(null, "", "/cabinet?vvdebug=1&vvmode=fixed");
      expect(readVvDebug()).toBe(true);
      expect(readVvMode()).toBe("fixed");
      window.history.replaceState(null, "", "/cabinet");
      expect(readVvDebug()).toBe(true);
      expect(readVvMode()).toBe("fixed");
      window.history.replaceState(null, "", "/cabinet?vvdebug=0");
      expect(readVvDebug()).toBe(false);
      expect(readVvMode()).toBe("page");
      window.history.replaceState(null, "", "/");
    });
  });

  describe("phone chat is a plain document (1.104)", () => {
    it("does not reset the page scroll in the document chat", () => {
      expect(shouldResetWindowScroll("/cabinet", false, true)).toBe(false);
      expect(shouldResetWindowScroll("/cabinet", false, false)).toBe(true);
    });

    it("is on only with data-chatdoc on a phone-width screen", () => {
      const root = document.documentElement;
      const mm = window.matchMedia;
      window.matchMedia = ((q: string) => ({ matches: q === "(max-width: 1023px)" })) as unknown as typeof window.matchMedia;
      root.removeAttribute("data-chatdoc");
      expect(isChatDoc()).toBe(false);
      root.setAttribute("data-chatdoc", "");
      expect(isChatDoc()).toBe(true);
      window.matchMedia = ((_q: string) => ({ matches: false })) as unknown as typeof window.matchMedia;
      expect(isChatDoc()).toBe(false);
      root.removeAttribute("data-chatdoc");
      window.matchMedia = mm;
    });

    it("CSS lets the document scroll and pins header and composer with sticky", () => {
      const css = readFileSync("src/styles.css", "utf8");
      const block = css.split("@media (max-width: 1023px) {\n  :root[data-cabinet][data-chatdoc]")[1] ?? "";
      expect(block).toContain("overflow-y: visible");
      expect(block).toMatch(/\[data-testid="cabinet-shell"\] \{\s*position: relative;/);
      expect(block).toMatch(/\[data-testid="onb-composer"\] \{\s*position: sticky;\s*bottom: 0;/);
      expect(block).toContain("padding-bottom: var(--onb-composer-h");
      expect(block).toContain("margin-top: calc(-1 * var(--onb-composer-h");
      expect(block).toContain("scroll-padding-bottom: var(--onb-composer-h");
      const cab = readFileSync("src/routes/_authenticated/cabinet.tsx", "utf8");
      expect(cab).toContain('root.setAttribute("data-chatdoc", "")');
      expect(cab).toContain('data-testid="cabinet-column"');
      expect(cab).toContain('data-testid="cabinet-main"');
      // предки поля с overflow:hidden ломают sticky
      expect(block).toContain('[data-testid="chat-video-flow"] > [data-testid="chat-video-wrap"]');
    });
  });
});
