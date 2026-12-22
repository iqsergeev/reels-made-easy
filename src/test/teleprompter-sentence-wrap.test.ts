import { describe, expect, it } from "vitest";
import { buildSpeechCues, normalizeSpeechText, splitSentences } from "@/lib/teleprompter";

describe("teleprompter sentence wrap", () => {
  it("never splits a sentence in the middle", () => {
    const text =
      "Ты правда должен выкладывать ролик, если сегодня тебе нечего сказать? Попробуй зайти с конкретного вопроса клиента, которым человек мучается каждый день.";
    const cues = buildSpeechCues(text);
    expect(cues.map((c) => c.text)).toEqual([
      "Ты правда должен выкладывать ролик, если сегодня тебе нечего сказать?",
      "Попробуй зайти с конкретного вопроса клиента, которым человек мучается каждый день.",
    ]);
  });

  it("glues single line breaks inside a sentence", () => {
    const text = "Открываешь камеру и\nначинаешь вымучивать тему.\nЗнакомо?\n\nИ тут вопрос.";
    expect(normalizeSpeechText(text)).toBe(
      "Открываешь камеру и начинаешь вымучивать тему.\nЗнакомо?\n\nИ тут вопрос.",
    );
    expect(buildSpeechCues(text).map((c) => c.text)).toEqual([
      "Открываешь камеру и начинаешь вымучивать тему.",
      "Знакомо?",
      "И тут вопрос.",
    ]);
  });

  it("does not break words and keeps all words", () => {
    const text = "Совет - выкладывай хоть что-нибудь главное каждый день! Зачем зрителю этот ролик?";
    const cues = buildSpeechCues(text);
    expect(cues.map((c) => c.text).join(" ")).toBe(text);
    for (const cue of cues) expect(cue.text).toMatch(/[.!?]$/u);
  });

  it("keeps closing quotes and an unfinished tail", () => {
    expect(splitSentences("Он сказал «привет.» А дальше")).toEqual(["Он сказал «привет.»", "А дальше"]);
  });
});
