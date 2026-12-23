import { describe, expect, it } from "vitest";
import { HELP_TURNS_KEPT, cleanHelpTurn, collapseDuplicateChatTurns, parseHelpTurns, upsertHelpTurn } from "./chat-help-turns";

describe("chat help turns storage", () => {
  it("keeps the message, then the answer for the same id, in time order", () => {
    let list = upsertHelpTurn([], { id: "b", at: 20, user: "Ок" });
    list = upsertHelpTurn(list, { id: "a", at: 10, user: "Тут?" });
    list = upsertHelpTurn(list, { id: "a", at: 10, user: "Тут?", answer: { kind: "text", text: "Тут!" } });
    expect(list.map((t) => t.id)).toEqual(["a", "b"]);
    expect(list[0]!.answer).toEqual({ kind: "text", text: "Тут!" });
    // Повторное сохранение без ответа ответ не стирает.
    list = upsertHelpTurn(list, { id: "a", at: 10, user: "Тут?" });
    expect(list[0]!.answer).toEqual({ kind: "text", text: "Тут!" });
  });

  it("drops junk, strips signed poster links and pending flags", () => {
    expect(cleanHelpTurn({ id: "x", at: 0, user: "a" })).toBeNull();
    expect(cleanHelpTurn({ id: "x", at: 5, user: "  " })).toBeNull();
    const t = cleanHelpTurn({
      id: "x",
      at: 5,
      user: "Что в календаре?",
      pending: true,
      section: "calendar",
      answer: { kind: "cards", summary: "Завтра 1", more: 0, items: [{ id: "o1", hook: "Хук", time: "09:00", posterUrl: "https://signed", platform: "instagram", handle: "me", day: "2026-11-27" }] },
    });
    expect(t).not.toHaveProperty("pending");
    expect(t?.answer?.kind === "cards" && t.answer.items[0]!.posterUrl).toBeNull();
  });

  it("keeps only the last turns", () => {
    const raw = Array.from({ length: HELP_TURNS_KEPT + 5 }, (_, i) => ({ id: `t${i}`, at: i + 1, user: "x" }));
    const list = parseHelpTurns(raw);
    expect(list).toHaveLength(HELP_TURNS_KEPT);
    expect(list[0]!.id).toBe("t5");
  });

  it("прячет повтор того же ответа и нажатие медиаплана без видео", () => {
    const reply = { kind: "text" as const, text: "Один и тот же ответ" };
    const collapsed = collapseDuplicateChatTurns([
      { id: "a", at: 1_000, user: "Сделай рилс", answer: reply },
      { id: "b", at: 2_000, user: "Сделай рилс", answer: reply },
      { id: "c", at: 20_000, user: "Сделай рилс", answer: reply },
      { id: "d", at: 21_000, user: "Поставить в медиаплан", answer: reply },
      { id: "e", at: 22_000, user: "Другой вопрос", answer: { kind: "text" as const, text: "Другой ответ" } },
    ]);
    expect(collapsed.map((turn) => turn.id)).toEqual(["a", "c", "e"]);
  });

  it("не обрезает длинный ответ OKI (карусель на 10 слайдов > 4000 символов) вместе с финальным CTA", () => {
    const cta = "Сохрани гайд и напиши в директ слово МАРШРУТ - отправлю чек-лист.";
    const longCarousel = "Слайд 1-10: ".repeat(500) + "\n\n" + cta;
    expect(longCarousel.length).toBeGreaterThan(4000);
    const cleaned = cleanHelpTurn({
      id: "carousel-10",
      at: 100,
      user: "Сделай карусель на 10 слайдов",
      answer: { kind: "text", text: longCarousel },
    });
    expect(cleaned?.answer?.kind).toBe("text");
    if (cleaned?.answer?.kind === "text") {
      expect(cleaned.answer.text).toBe(longCarousel);
      expect(cleaned.answer.text).toContain(cta);
    }
  });
});
