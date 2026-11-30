import { describe, expect, it } from "vitest";
import { placeTurnsBeforeAnswers } from "@/lib/chat-timeline";
import { ONB_START, onbReduce, parseOnboardingState } from "@/lib/onboarding-chat";

describe("порядок сообщений в чате распаковки (1.166)", () => {
  it("«Хай» (ход помощника) до ответа «ничем» встаёт перед ответом", () => {
    const hi = { id: "t-hi", at: 1_000 };
    const later = { id: "t-later", at: 3_000 };
    const { before, rest } = placeTurnsBeforeAnswers([later, hi], [{ key: "focus", at: 2_000 }]);
    expect(before.get("focus")?.map((t) => t.id)).toEqual(["t-hi"]);
    expect(rest.map((t) => t.id)).toEqual(["t-later"]);
  });

  it("ходы между ответами уходят к следующему ответу, одинаковое время - по id", () => {
    const turns = [
      { id: "b", at: 1_500 },
      { id: "a", at: 1_500 },
      { id: "c", at: 2_500 },
    ];
    const { before, rest } = placeTurnsBeforeAnswers(turns, [
      { key: "what", at: 3_000 },
      { key: "who", at: 2_000 },
    ]);
    expect(before.get("who")?.map((t) => t.id)).toEqual(["a", "b"]);
    expect(before.get("what")?.map((t) => t.id)).toEqual(["c"]);
    expect(rest).toEqual([]);
  });

  it("без времени ответов (старые данные) все ходы остаются в общей ленте", () => {
    const { before, rest } = placeTurnsBeforeAnswers([{ id: "x", at: 5 }], []);
    expect(before.size).toBe(0);
    expect(rest.map((t) => t.id)).toEqual(["x"]);
  });

  it("время ответа сохраняется в состоянии и переживает перезагрузку", () => {
    const at = "2026-12-01T00:00:02.000Z";
    const s = onbReduce({ ...ONB_START, tier: "free", step: "focus" }, { type: "answer", step: "focus", text: "ничем", at });
    expect(s.answeredAt?.focus).toBe(at);
    const back = parseOnboardingState(JSON.parse(JSON.stringify(s)));
    expect(back.answeredAt?.focus).toBe(at);
    expect(parseOnboardingState({ ...s, answeredAt: { focus: "мусор" } }).answeredAt).toBeUndefined();
  });
});
