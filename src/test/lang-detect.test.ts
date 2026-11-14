import { expect, it } from "vitest";
import { detectLang } from "../lib/i18n";

it("defaults to Russian when nothing is saved", () => {
  expect(detectLang(null, ["en-US"], "America/New_York")).toBe("ru");
  expect(detectLang(null, ["ru-RU"], "America/New_York")).toBe("ru");
  expect(detectLang(null, ["en-US"], "Europe/Moscow")).toBe("ru");
  expect(detectLang(null, [], "")).toBe("ru");
});

it("respects a saved English choice even in a Russian browser", () => {
  expect(detectLang("en", ["ru-RU"], "Europe/Moscow")).toBe("en");
});

it("respects a saved Russian choice", () => {
  expect(detectLang("ru", ["en-US"], "America/New_York")).toBe("ru");
});
