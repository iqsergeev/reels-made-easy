import { describe, expect, it } from "vitest";
import { createHelpJsonAnswerStreamer } from "./oki-stream-json";

describe("createHelpJsonAnswerStreamer", () => {
  it("стримит answer по кускам, корректно разворачивает escape и вырезает [[oki-next:...]]", () => {
    const payload = JSON.stringify({
      intent: "help",
      day: null,
      period: null,
      answer: 'Привет!\nВот "план":\n1. Хук — \u0442\u0435\u0441\u0442\n[[oki-next:hooks,scenario]]',
    }).replace("\\u0442\\u0435\\u0441\\u0442", "\u0442\u0435\u0441\u0442");

    // Прогоняем по 1 символу - самый жёсткий тест границ escape-последовательностей и тега.
    const s = createHelpJsonAnswerStreamer();
    let out = "";
    for (const ch of payload) {
      out += s.push(ch);
    }
    expect(out).toBe('Привет!\nВот "план":\n1. Хук — тест\n');
    expect(s.visibleText()).toBe(out);
  });

  it("не стримит answer для intent=schedule/hooks, если forceHelp=false", () => {
    const payload = JSON.stringify({ intent: "hooks", day: null, period: null, answer: "Три хука" });
    const s = createHelpJsonAnswerStreamer();
    let out = "";
    for (let i = 0; i < payload.length; i += 3) out += s.push(payload.slice(i, i + 3));
    expect(out).toBe("");
  });

  it("стримит answer для intent=hooks, если forceHelp=true", () => {
    const payload = JSON.stringify({ intent: "hooks", day: null, period: null, answer: "Сценарий готов" });
    const s = createHelpJsonAnswerStreamer({ forceHelp: true });
    let out = "";
    for (let i = 0; i < payload.length; i += 4) out += s.push(payload.slice(i, i + 4));
    expect(out).toBe("Сценарий готов");
  });

  it("тихо обрабатывает answer: null", () => {
    const payload = JSON.stringify({ intent: "help", day: null, period: null, answer: null });
    const s = createHelpJsonAnswerStreamer();
    expect(s.push(payload)).toBe("");
    expect(s.visibleText()).toBe("");
  });
});
