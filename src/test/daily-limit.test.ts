import { describe, expect, it } from "vitest";
import {
  dailyLimitMessage,
  formatWait,
  isDailyLimitMessage,
  limitOpensIn,
  msUntilNextUtcDay,
} from "@/lib/daily-limit";
import { isIdentityQuestion, mentionsProvider } from "@/lib/cabinet-help";

const H = 3600 * 1000;
const M = 60 * 1000;

describe("daily limit: срок до сброса", () => {
  it("считает время до полуночи UTC", () => {
    const now = Date.UTC(2026, 11, 7, 20, 40, 0);
    expect(msUntilNextUtcDay(now)).toBe(3 * H + 20 * M);
  });
  it("форматирует часы и минуты, меньше часа - только минуты", () => {
    expect(formatWait(3 * H + 20 * M)).toBe("3 ч 20 мин");
    expect(formatWait(40 * M)).toBe("40 мин");
    expect(formatWait(2 * H)).toBe("2 ч");
    expect(formatWait(5 * 1000)).toBe("1 мин");
    expect(formatWait(3 * H + 20 * M, "en")).toBe("3 h 20 min");
  });
  it("сообщения без «попробуй завтра» и со сроком", () => {
    const ms = 3 * H + 20 * M;
    expect(dailyLimitMessage("questions", "ru", { ms })).toBe(
      "На сегодня лимит вопросов исчерпан - 15 в день. Новые вопросы откроются через 3 ч 20 мин.",
    );
    expect(dailyLimitMessage("breakdowns", "ru", { ms: 40 * M, skip: true })).toBe(
      "На сегодня лимит разборов исчерпан. Новые разборы откроются через 40 мин или пропусти шаг.",
    );
    expect(limitOpensIn("generations", "en", ms)).toBe("New generations open in 3 h 20 min");
    for (const kind of ["questions", "generations", "breakdowns", "clarifications", "any"] as const) {
      for (const lang of ["ru", "en"] as const) {
        const text = dailyLimitMessage(kind, lang, { ms });
        expect(text).not.toMatch(/завтра|tomorrow|—/i);
        expect(isDailyLimitMessage(text)).toBe(true);
      }
    }
    expect(isDailyLimitMessage("Не получилось ответить.")).toBe(false);
  });
});

describe("OKI: названия трёх сервисов - только про MCP", () => {
  it("про подключение MCP ChatGPT, Grok и Claude называть можно", () => {
    expect(mentionsProvider("Подключи MCP - это твоя подписка ChatGPT, Grok или Claude")).toBe(false);
  });
  it("без MCP и про саму модель - по-прежнему нельзя", () => {
    expect(mentionsProvider("Я работаю на ChatGPT")).toBe(true);
    expect(mentionsProvider("MCP работает, а я на Gemini")).toBe(true);
    expect(isIdentityQuestion("ты ChatGPT?")).toBe(true);
    expect(isIdentityQuestion("как подключить MCP к ChatGPT")).toBe(false);
  });
});
