import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ThemeToggle } from "../components/landing/PageControls";
import { DEFAULT_THEME, THEME_INIT_SCRIPT, THEME_KEY, resolveTheme } from "@/lib/theme";

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset["theme"];
});

it("uses the light theme on the first visit", () => {
  localStorage.clear();
  render(<ThemeToggle />);
  expect(document.documentElement.dataset["theme"]).toBe("light");
});

it("keeps an explicitly chosen dark theme", () => {
  localStorage.setItem("reels-theme", "dark");
  render(<ThemeToggle />);
  expect(document.documentElement.dataset["theme"]).toBe("dark");
});

it("preserves an explicitly saved light theme", () => {
  localStorage.setItem("reels-theme", "light");
  render(<ThemeToggle />);
  expect(document.documentElement.dataset["theme"]).toBe("light");
});

describe("тема по умолчанию", () => {
  it("светлая, если человек не выбирал; тёмная только по явному выбору", () => {
    expect(DEFAULT_THEME).toBe("light");
    expect(resolveTheme(null)).toBe("light");
    expect(resolveTheme("light")).toBe("light");
    expect(resolveTheme("garbage")).toBe("light");
    expect(resolveTheme("dark")).toBe("dark");
  });

  it("скрипт в <head> ставит тёмную только тем, кто её выбрал", () => {
    document.documentElement.dataset["theme"] = "light";
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset["theme"]).toBe("light");
    localStorage.setItem(THEME_KEY, "dark");
    new Function(THEME_INIT_SCRIPT)();
    expect(document.documentElement.dataset["theme"]).toBe("dark");
  });
});
