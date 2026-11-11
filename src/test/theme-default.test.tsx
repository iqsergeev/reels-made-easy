import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ThemeToggle } from "../components/landing/PageControls";

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset["theme"];
});

it("uses the dark theme on the first visit", () => {
  localStorage.clear();
  render(<ThemeToggle />);
  expect(document.documentElement.dataset["theme"]).toBe("dark");
});

it("preserves an explicitly saved light theme", () => {
  localStorage.setItem("reels-theme", "light");
  render(<ThemeToggle />);
  expect(document.documentElement.dataset["theme"]).toBe("light");
});
