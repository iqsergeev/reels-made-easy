import { describe, expect, it } from "vitest";
import { parseHookNumberUnit, splitHookStats, wordsToDigits } from "@/lib/hook-stat";

describe("wordsToDigits", () => {
  it("turns Russian number words into digits", () => {
    expect(wordsToDigits("семь лет")).toBe("7 лет");
    expect(wordsToDigits("девяносто процентов")).toBe("90%");
    expect(wordsToDigits("три процента")).toBe("3%");
    expect(wordsToDigits("сорок раз")).toBe("40 раз");
    expect(wordsToDigits("две минуты")).toBe("2 минуты");
    expect(wordsToDigits("двадцать пять минут")).toBe("25 минут");
    expect(wordsToDigits("сто пятьдесят просмотров")).toBe("150 просмотров");
    expect(wordsToDigits("семьдесят пять лет")).toBe("75 лет");
    expect(wordsToDigits("не одиннадцать лет, а двенадцать дней")).toBe("не 11 лет, а 12 дней");
    expect(wordsToDigits("двадцать пять")).toBe("двадцать пять");
    expect(wordsToDigits("Как мы сбили цену на миллион")).toBe("Как мы сбили цену на 1 млн");
    expect(wordsToDigits("Эту квартиру смотрели сорок раз. Почему не купили")).toBe(
      "Эту квартиру смотрели 40 раз. Почему не купили",
    );
    expect(wordsToDigits("полтора часа")).toBe("1,5 часа");
  });

  it("turns English number words into digits", () => {
    expect(wordsToDigits("seven years")).toBe("7 years");
    expect(wordsToDigits("ninety percent")).toBe("90%");
    expect(wordsToDigits("ten minutes")).toBe("10 minutes");
    expect(wordsToDigits("forty views")).toBe("40 views");
    expect(wordsToDigits("twenty-five minutes")).toBe("25 minutes");
    expect(wordsToDigits("two hundred views")).toBe("200 views");
    expect(wordsToDigits("one million")).toBe("1 million");
    expect(wordsToDigits("Hook two already")).toBe("Hook two already");
  });

  it("leaves ordinary text and hyphenated words alone", () => {
    expect(wordsToDigits("")).toBe("");
    expect(wordsToDigits("Я долго молчал об этом")).toBe("Я долго молчал об этом");
    expect(wordsToDigits("по механикам роликов-миллионников")).toBe(
      "по механикам роликов-миллионников",
    );
    expect(wordsToDigits("уже 7 лет и 90%")).toBe("уже 7 лет и 90%");
    expect(wordsToDigits("Хук два - тоже")).toBe("Хук два - тоже");
    expect(wordsToDigits("Один кадр = 5 разных рилс")).toBe("Один кадр = 5 разных рилс");
  });
});

describe("parseHookNumberUnit", () => {
  it("splits a number and its unit in Russian and English", () => {
    expect(parseHookNumberUnit("семь лет")).toEqual({ number: "7", unit: "лет" });
    expect(parseHookNumberUnit("девяносто процентов")).toEqual({ number: "90", unit: "%" });
    expect(parseHookNumberUnit("ten minutes")).toEqual({ number: "10", unit: "minutes" });
    expect(parseHookNumberUnit("90%")).toEqual({ number: "90", unit: "%" });
    expect(parseHookNumberUnit("10k")).toEqual({ number: "10", unit: "k" });
    expect(parseHookNumberUnit("Эта ошибка старит на 7 лет")).toEqual({ number: "7", unit: "лет" });
    expect(parseHookNumberUnit("Как мы сбили цену на миллион")).toEqual({ number: "1", unit: "млн" });
    expect(parseHookNumberUnit("Без чисел в хуке")).toBeNull();
    expect(parseHookNumberUnit("в 2024 году")).toEqual({ number: "2024", unit: "году" });
    expect(parseHookNumberUnit("в 11 вечера")).toBeNull();
  });
});

describe("splitHookStats", () => {
  it("keeps several stats in one hook and leaves the rest as text", () => {
    const parts = splitHookStats("За 7 лет и 90%");
    expect(parts).toEqual([
      { kind: "text", value: "За " },
      { kind: "stat", number: "7", unit: "лет", glue: " " },
      { kind: "text", value: " и " },
      { kind: "stat", number: "90", unit: "%", glue: "" },
    ]);
    expect(splitHookStats("Просто текст")).toEqual([{ kind: "text", value: "Просто текст" }]);
  });
});
