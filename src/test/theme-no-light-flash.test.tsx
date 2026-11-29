import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { useEffect, useState } from "react";
import { THEME_KEY, useSiteTheme } from "@/lib/theme";
import { readFileSync } from "node:fs";

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete document.documentElement.dataset["theme"];
});

function Picker() {
  useSiteTheme();
  return null;
}

/** Как в «Мой аккаунт» при открытии истории обновлений: переключатель темы живёт один кадр. */
function Host() {
  const [show, setShow] = useState(true);
  useEffect(() => setShow(false), []);
  return show ? <Picker /> : null;
}

it("тёмная тема не сбрасывается в светлую, если переключатель темы размонтирован сразу", () => {
  localStorage.setItem(THEME_KEY, "dark");
  document.documentElement.dataset["theme"] = "dark";
  render(<Host />);
  expect(document.documentElement.dataset["theme"]).toBe("dark");
});

it("вариант dark: срабатывает по data-theme, а не по классу .dark", () => {
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/@custom-variant dark \(&:is\(\[data-theme="dark"\]/);
  expect(css).not.toMatch(/\.dark \*/);
});
