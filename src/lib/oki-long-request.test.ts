import { describe, expect, it } from "vitest";
import { isLongOkiRequest } from "./cabinet-help.functions";

describe("isLongOkiRequest", () => {
  it("контент-план и 10+ роликов - долгий ответ", () => {
    expect(isLongOkiRequest("Сделай контент-план на 30 роликов")).toBe(true);
    expect(isLongOkiRequest("Придумай 15 идей для рилс")).toBe(true);
    expect(isLongOkiRequest("Make a content plan for a month")).toBe(true);
  });
  it("обычный вопрос - короткий", () => {
    expect(isLongOkiRequest("Придумай 3 хука")).toBe(false);
    expect(isLongOkiRequest("как загрузить подложки")).toBe(false);
  });
});
