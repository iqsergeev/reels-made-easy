import { describe, expect, it } from "vitest";
import { applyOnboardingTier, parseOnboardingState } from "@/lib/onboarding-chat";

const stored = {
  v: 1,
  step: "results",
  tier: "paid",
  answers: { who: "Я детский психолог", focus: "Я детский психолог" },
  direction: { niche: "blog", subtype: "psychologist", source: "ai", confirmed: true },
  results: { headlines: [{ text: "Хук", caption: "" }], hooks: [], scripts: [], checks: [], generatedAt: "x" },
  refineDone: false,
  completedAt: "2026-11-25T02:53:21.332Z",
};

describe("finished results survive a tier change", () => {
  it("free answers saved as paid after a hook rewrite still open on results", () => {
    const s = applyOnboardingTier(parseOnboardingState(stored), true);
    expect(s.step).toBe("results");
    expect(s.results?.headlines).toHaveLength(1);
  });

  it("unfinished onboarding still goes back to the first open question", () => {
    const s = parseOnboardingState({ ...stored, completedAt: null });
    expect(s.step).toBe("what");
  });
});
