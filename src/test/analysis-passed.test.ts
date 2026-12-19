import { describe, expect, it } from "vitest";
import { analysisSectionTitle, isAnalysisPassed } from "@/lib/analysis-passed";

describe("подпись разбора аккаунта", () => {
  it("не пройден - «Разобрать аккаунт» / Audit Account", () => {
    expect(isAnalysisPassed(null)).toBe(false);
    expect(isAnalysisPassed({ status: "connected", brandProfile: null })).toBe(false);
    expect(isAnalysisPassed({ status: "running", brandProfile: "" })).toBe(false);
    expect(analysisSectionTitle(false)).toBe("Разобрать аккаунт");
    expect(analysisSectionTitle(false, "en")).toBe("Audit Account");
  });
  it("пройден - «База знаний о тебе» / Knowledge base about you", () => {
    expect(isAnalysisPassed({ status: "completed" })).toBe(true);
    expect(isAnalysisPassed({ status: "running", brandProfile: "Профиль" })).toBe(true);
    expect(analysisSectionTitle(true)).toBe("База знаний о тебе");
    expect(analysisSectionTitle(true, "en")).toBe("Knowledge base about you");
  });
});
