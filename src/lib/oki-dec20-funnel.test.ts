import { describe, expect, it } from "vitest";
import { humanizeRussianText } from "./text-humanizer.server";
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
    expect(fork).toMatch(/ссылке или @нику/);
    expect(fork.match(/несколько вопросов/g)?.length).toBe(1);
    expect(fork).not.toMatch(/zernio|тариф|цех|—|подключить аккаунт/i);
    expect(questionsBranchText("ru")).toMatch(/Чем ты занимаешься/);
    expect(analysisBranchText("ru", false)).toMatch(/ссылку на профиль Instagram или @ник/);
    expect(analysisBranchText("ru", false)).toMatch(/открытую страницу/);
    expect(analysisBranchText("ru", false)).toMatch(/несколько вопросов/);
    expect(analysisBranchText("ru", false)).not.toMatch(/API-ключ|Зарегистрируйся|zernio|сторонн/i);
    expect(detectDec20Choice("Несколько вопросов")).toBe("questions");
    expect(detectDec20Choice("Анализ аккаунта")).toBe("analysis");
  });

  it("тексты воронки проходят хьюманизер без правок и звучат на «ты»", () => {
    const texts = [
      newcomerForkText("ru"),
      analysisBranchText("ru", false),
      analysisBranchText("ru", true),
      questionsBranchText("ru"),
    ];
    for (const text of texts) {
      expect(humanizeRussianText(text)).toBe(text);
      expect(text).not.toMatch(/[—–]|тариф|\bвы\b|важно отметить|с радостью/i);
    }
  });
});
