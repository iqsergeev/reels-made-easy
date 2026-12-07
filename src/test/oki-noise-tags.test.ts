import { describe, expect, it } from "vitest";
import { stripOkiNoiseTags } from "@/lib/oki-noise-tags";

describe("stripOkiNoiseTags", () => {
  it("шумовая пометка целиком - пустая строка", () => {
    for (const t of ["[щелчки]", "[музыка]", "[смех]", "[noise]", "(кашель)", "［шум］", "（кашель）", " [щелчки] "]) {
      expect(stripOkiNoiseTags(t)).toBe("");
    }
  });
  it("несколько пометок подряд - пустая строка", () => {
    expect(stripOkiNoiseTags("[щелчки] [музыка]")).toBe("");
    expect(stripOkiNoiseTags("[шум].")).toBe("");
  });
  it("смешанная реплика - пометки вырезаны, речь остаётся", () => {
    expect(stripOkiNoiseTags("[щелчки] Здорово, чел")).toBe("Здорово, чел");
    expect(stripOkiNoiseTags("Здорово, чел [музыка]")).toBe("Здорово, чел");
    expect(stripOkiNoiseTags("Привет (кашель) как дела?")).toBe("Привет как дела?");
  });
  it("пометки в звёздочках тоже вырезаются", () => {
    expect(stripOkiNoiseTags("*sounds*")).toBe("");
    expect(stripOkiNoiseTags("*щелчки* Привет")).toBe("Привет");
    expect(stripOkiNoiseTags("2 * 3 = 6")).toBe("2 * 3 = 6");
  });
  it("обычная речь не меняется", () => {
    expect(stripOkiNoiseTags("Сделай мне рилс про кофе")).toBe("Сделай мне рилс про кофе");
  });
});
