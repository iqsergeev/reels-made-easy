import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeToggle } from "../components/landing/PageControls";
import { DEFAULT_THEME_CHOICE, THEME_INIT_SCRIPT, THEME_KEY, resolveTheme } from "@/lib/theme";

let systemDark = false;
let listeners: ((e: { matches: boolean }) => void)[] = [];
beforeEach(() => {
  systemDark = false;
  listeners = [];
  window.matchMedia = ((q: string) => ({
    get matches() {
      return q.includes("dark") ? systemDark : false;
    },
    media: q,
    addEventListener: (_: string, l: (e: { matches: boolean }) => void) => listeners.push(l),
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset["theme"];
});

it("follows the system theme on the first visit", () => {
  systemDark = true;
  render(<ThemeToggle />);
  expect(document.documentElement.dataset["theme"]).toBe("dark");
  act(() => listeners.forEach((l) => l({ matches: false })));
  expect(document.documentElement.dataset["theme"]).toBe("light");
});

it("keeps an explicitly chosen theme regardless of the system", () => {
  systemDark = true;
  localStorage.setItem(THEME_KEY, "light");
  render(<ThemeToggle />);
  expect(document.documentElement.dataset["theme"]).toBe("light");
});

it("header toggle saves an explicit choice", () => {
  render(<ThemeToggle />);
  fireEvent.click(screen.getByRole("button"));
  expect(localStorage.getItem(THEME_KEY)).toBe("dark");
  expect(document.documentElement.dataset["theme"]).toBe("dark");
});

describe("тема по умолчанию", () => {
  it("как в системе, пока человек не выбрал сам", () => {
    expect(DEFAULT_THEME_CHOICE).toBe("system");
    expect(resolveTheme(null, false)).toBe("light");
    expect(resolveTheme(null, true)).toBe("dark");
    expect(resolveTheme("garbage", true)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("скрипт в <head> ставит выбранную или системную тему", () => {
    systemDark = false;
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset["theme"]).toBe("light");
    systemDark = true;
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset["theme"]).toBe("dark");
    localStorage.setItem(THEME_KEY, "light");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset["theme"]).toBe("light");
  });
});
