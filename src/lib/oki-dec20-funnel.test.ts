import { describe, expect, it } from "vitest";
import { DEEP_TOPICS, EXPRESS_TOPICS, QUICK_TOPICS } from "./author-unpack";
import {
  DEC20_DEEP_RU,
  DEC20_EXPRESS_RU,
  DEC20_FULL_RU,
  analysisBranchText,
  detectDec20Choice,
  newcomerForkText,
  questionsBranchText,
} from "./oki-dec20-funnel";

describe("воронка 20 декабря", () => {
  it("онбординг «Быстро», «Подробно» и дополнительная распаковка совпадают с записью", () => {
    expect(EXPRESS_TOPICS.map((t) => t.q)).toEqual([...DEC20_EXPRESS_RU]);
    expect(QUICK_TOPICS.map((t) => t.q)).toEqual([...DEC20_FULL_RU]);
    expect(DEEP_TOPICS.map((t) => t.q)).toEqual([...DEC20_DEEP_RU]);
  });

  it("новичку даёт выбор анализа или вопросов и не называет сторонние сервисы", () => {
    const fork = newcomerForkText("ru");
    expect(fork).toMatch(/Что выберешь/);
    expect(fork).toMatch(/пять бесплатных видео/);
    expect(fork.match(/несколько вопросов/g)?.length).toBe(1);
    expect(fork).not.toMatch(/zernio|тариф|цех|—/i);
    expect(questionsBranchText("ru")).toMatch(/Чем ты занимаешься/);
    expect(analysisBranchText("ru", false)).toMatch(/API-ключ/);
    expect(analysisBranchText("ru", false)).toMatch(/несколько вопросов/);
    expect(analysisBranchText("ru", false)).not.toMatch(/zernio|сторонн/i);
    expect(detectDec20Choice("Несколько вопросов")).toBe("questions");
    expect(detectDec20Choice("Анализ аккаунта")).toBe("analysis");
  });
});
