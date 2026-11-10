import { expect, it } from "vitest";
import { detectLang } from "../lib/i18n";

it("shows Russian to Russian-language browsers", () => {
  expect(detectLang(null, ["ru-RU"], "America/New_York")).toBe("ru");
});
it("shows Russian to visitors in Russian time zones", () => {
  expect(detectLang(null, ["en-US"], "Europe/Moscow")).toBe("ru");
});
it("shows English to other visitors", () => {
  expect(detectLang(null, ["en-US"], "America/New_York")).toBe("en");
});
it("respects a saved choice", () => {
  expect(detectLang("en", ["ru-RU"], "Europe/Moscow")).toBe("en");
});
