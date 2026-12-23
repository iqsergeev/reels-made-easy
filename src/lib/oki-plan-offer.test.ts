import { describe, expect, it } from "vitest";
import { newcomerForkText, okiPlanPromptRule } from "./oki-dec20-funnel";
import { startInChatAnswer } from "./cabinet-help";

describe("OKI offers by plan", () => {
  it("subscriber/admin gets no demo offers", () => {
    const t = startInChatAnswer("С чего начать?", null, true)!.text;
    expect(t).not.toMatch(/бесплатн|демо|подписк|тариф/i);
    expect(newcomerForkText("en", true)).not.toMatch(/free|demo|subscri/i);
    expect(okiPlanPromptRule(true, "ru")).toMatch(/активная подписка/);
  });
  it("demo mentions 100 credits, not free videos", () => {
    const t = startInChatAnswer("С чего начать?")!.text;
    expect(t).toContain("100 кредитов");
    expect(t).not.toMatch(/бесплатн|—/);
    expect(okiPlanPromptRule(false, "ru")).toMatch(/100 кредитов/);
  });
});
