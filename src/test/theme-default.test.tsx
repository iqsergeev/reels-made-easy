import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ThemeToggle } from "../components/landing/PageControls";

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

it("preserves an explicitly saved dark theme", () => {
  localStorage.setItem("reels-theme", "dark");
  render(<ThemeToggle />);
  expect(document.documentElement.dataset["theme"]).toBe("dark");
});