import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, act } from "@testing-library/react";
import { LangProvider } from "@/lib/i18n";
import {
  BOOT_LOADER_BRAND,
  BOOT_LOADER_CSS,
  BOOT_LOADER_LINES,
  BOOT_LOADER_TIMING,
  bootLoaderShellScript,
  bootLoaderText,
  bootLoaderVisible,
  initialBootLoaderState,
  isCabinetPath,
  normalizeBootLoaderIndex,
  stepBootLoader,
} from "@/lib/boot-loader";
import { BootLoaderView } from "@/components/cabinet/BootLoader";

const FORBIDDEN_RU = /партия|ниш[аиеу]|—|–/;
const FORBIDDEN_EN = /niche|party\b|batch\b|—|–/;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.getElementById("boot-loader")?.remove();
});

describe("boot loader lines", () => {
  it("ru and en have the same number of true feature lines", () => {
    expect(BOOT_LOADER_LINES.ru).toHaveLength(BOOT_LOADER_LINES.en.length);
    expect(BOOT_LOADER_LINES.ru).toHaveLength(6);
  });

  it("uses informal ты, направление, охватные ролики, and only the short dash", () => {
    const ru = BOOT_LOADER_LINES.ru.join("\n");
    expect(ru).toMatch(/твоих|твоё/);
    expect(ru).toContain("направление");
    expect(ru).toContain("охватные ролики");
    expect(ru).not.toMatch(FORBIDDEN_RU);
    expect(BOOT_LOADER_LINES.en.join("\n")).not.toMatch(FORBIDDEN_EN);
    expect(BOOT_LOADER_LINES.en.join("\n")).toContain("direction");
    expect(BOOT_LOADER_LINES.en.join("\n")).toContain("reach reels");
  });

  it("lists the features requested by the product, in both languages", () => {
    expect(BOOT_LOADER_LINES.ru).toEqual([
      "Собираю ролики из твоих подложек",
      "Пишу хуки под твоё направление",
      "Ставлю ролики в медиаплан",
      "Публикую в Instagram и TikTok",
      "Режу видео с YouTube на клипы",
      "Делаю охватные ролики по шаблонам",
    ]);
    expect(BOOT_LOADER_LINES.en).toEqual([
      "Assembling reels from your backings",
      "Writing hooks for your direction",
      "Adding reels to your media plan",
      "Publishing to Instagram and TikTok",
      "Cutting YouTube videos into clips",
      "Making reach reels from templates",
    ]);
    expect(BOOT_LOADER_BRAND.ru).toBe("Хитрые Reels");
    expect(BOOT_LOADER_BRAND.en).toBe("Clever Reels");
  });
});

describe("boot loader state machine", () => {
  const lines = BOOT_LOADER_LINES.ru;
  const t = BOOT_LOADER_TIMING;

  it("stays hidden during the first 300 ms so a fast load does not flash", () => {
    let state = initialBootLoaderState();
    state = stepBootLoader(state, t.showDelayMs - 1, lines);
    expect(bootLoaderVisible(state)).toBe(false);
    expect(bootLoaderText(lines, state)).toBe("");
    state = stepBootLoader(state, 1, lines);
    expect(bootLoaderVisible(state)).toBe(true);
    expect(state.phase).toBe("typing");
  });

  it("types a line, holds, erases, then types the next", () => {
    let state = initialBootLoaderState();
    state = stepBootLoader(state, t.showDelayMs, lines);
    const first = lines[0];
    state = stepBootLoader(state, t.typeMs * first.length, lines);
    expect(bootLoaderText(lines, state)).toBe(first);
    expect(state.phase).toBe("hold");
    state = stepBootLoader(state, t.holdMs, lines);
    expect(state.phase).toBe("erasing");
    state = stepBootLoader(state, t.eraseMs * first.length, lines);
    expect(bootLoaderText(lines, state)).toBe("");
    expect(state.phase).toBe("gap");
    state = stepBootLoader(state, t.gapMs, lines);
    expect(state.phase).toBe("typing");
    expect(state.index).toBe(1);
    state = stepBootLoader(state, t.typeMs, lines);
    expect(bootLoaderText(lines, state)).toBe(lines[1].slice(0, 1));
  });

  it("loops back to the first line", () => {
    let state = initialBootLoaderState();
    state = stepBootLoader(state, t.showDelayMs, lines);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]!;
      state = stepBootLoader(
        state,
        t.typeMs * line.length + t.holdMs + t.eraseMs * line.length + t.gapMs,
        lines,
      );
    }
    expect(normalizeBootLoaderIndex(state.index, lines.length)).toBe(0);
    expect(state.phase).toBe("typing");
  });

  it("in reduced motion shows a full line, then the next, without typing", () => {
    let state = initialBootLoaderState();
    state = stepBootLoader(state, t.showDelayMs, lines, true);
    expect(bootLoaderVisible(state)).toBe(true);
    expect(bootLoaderText(lines, state)).toBe(lines[0]);
    expect(state.phase).toBe("hold");
    state = stepBootLoader(state, t.reducedRotateMs, lines, true);
    expect(bootLoaderText(lines, state)).toBe(lines[1]);
    expect(state.phase).toBe("hold");
  });
});

describe("boot loader shell", () => {
  it("is only for /cabinet", () => {
    expect(isCabinetPath("/cabinet")).toBe(true);
    expect(isCabinetPath("/cabinet/")).toBe(true);
    expect(isCabinetPath("/login")).toBe(false);
    expect(isCabinetPath("/")).toBe(false);
  });

  it("inline script is valid JS, has no secrets, and includes the lines", () => {
    const script = bootLoaderShellScript("ru");
    expect(() => new Function(script)).not.toThrow();
    expect(script).toContain("Собираю ролики из твоих подложек");
    expect(script).toContain('getElementById("boot-loader")');
    expect(script).not.toMatch(/insertBefore|createElement/);
    expect(script).not.toMatch(/sk-|api[_-]?key|secret|password|token/i);
    expect(BOOT_LOADER_CSS).toContain("prefers-reduced-motion");
    expect(BOOT_LOADER_CSS).toContain("min-height:2.75rem");
  });
});

describe("boot loader view", () => {
  it("does not show text before the delay, then types the first line", async () => {
    vi.stubGlobal(
      "matchMedia",
      (q: string) =>
        ({
          matches: false,
          media: q,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => true,
          onchange: null,
        }) as unknown as MediaQueryList,
    );

    let now = 0;
    vi.stubGlobal("performance", { now: () => now });
    const raf: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      raf.push(cb);
      return raf.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <BootLoaderView reducedMotion={false} />
      </LangProvider>,
    );

    const overlay = screen.getByTestId("boot-loader");
    expect(overlay.classList.contains("boot-loader-visible")).toBe(false);
    expect(overlay).not.toHaveTextContent("Собираю ролики");

    const flush = (dt: number) => {
      now += dt;
      const queue = raf.splice(0);
      act(() => {
        for (const cb of queue) cb(now);
      });
    };

    flush(299);
    expect(overlay.classList.contains("boot-loader-visible")).toBe(false);
    flush(1);
    expect(overlay.classList.contains("boot-loader-visible")).toBe(true);

    const first = BOOT_LOADER_LINES.ru[0];
    flush(BOOT_LOADER_TIMING.typeMs * first.length);
    expect(overlay).toHaveTextContent(first);

    cleanup();
    expect(document.getElementById("boot-loader")).toBeNull();
  });

  it("reduced motion shows a complete line, not a caret typing", () => {
    vi.stubGlobal(
      "matchMedia",
      (q: string) =>
        ({
          matches: String(q).includes("reduced-motion"),
          media: q,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => true,
          onchange: null,
        }) as unknown as MediaQueryList,
    );
    let now = 0;
    vi.stubGlobal("performance", { now: () => now });
    const raf: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
      raf.push(cb);
      return raf.length;
    });
    vi.stubGlobal("cancelAnimationFrame", () => {});

    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <BootLoaderView reducedMotion />
      </LangProvider>,
    );
    now += BOOT_LOADER_TIMING.showDelayMs;
    act(() => {
      const queue = raf.splice(0);
      for (const cb of queue) cb(now);
    });
    const overlay = screen.getByTestId("boot-loader");
    expect(overlay).toHaveTextContent(BOOT_LOADER_LINES.ru[0]);
    expect(overlay.querySelector(".boot-loader-caret")).toBeNull();
  });
});
