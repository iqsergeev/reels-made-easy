import { describe, expect, it } from "vitest";
import { emptyProfile, type AuthorProfile } from "./author-unpack";
import {
  MEMORY_PORTRAIT_MAX,
  buildMemoryPortrait,
  clampPortrait,
  memoryPortraitPromptLine,
  portraitCounter,
} from "./memory-portrait";

function profile(): AuthorProfile {
  const p = emptyProfile();
  p.summary = { text: "Риелтор, 6 лет, 120 сделок", src: [1] };
  p.offer = { text: "Подбор квартиры под ключ", src: [2] };
  p.client = { text: "Семьи 30-40 лет", src: [3] };
  p.pains = [{ text: "Боятся переплатить", src: [3] }];
  p.desires = [{ text: "Купить без стресса", src: [3] }];
  p.tone = { text: "На «ты», спокойно, с лёгкой иронией", src: [4] };
  p.taboo = [{ text: "Давить сроками", src: [5] }];
  p.myths = [{ text: "Ипотека - всегда кабала", src: [5] }];
  p.faq = [{ text: "Сколько стоит работа риелтора?", src: [6] }];
  return p;
}

describe("портрет «Базы знаний о тебе»", () => {
  it("нет профиля - пустая строка", () => {
    expect(buildMemoryPortrait(null)).toBe("");
  });

  it("пять блоков по порядку, данные профиля на месте", () => {
    const t = buildMemoryPortrait(profile());
    const heads = ["1. Кто ты", "2. Аудитория", "3. Голос", "4. Подход к контенту", "5. Как общаться"];
    let at = -1;
    for (const h of heads) {
      const i = t.indexOf(h);
      expect(i).toBeGreaterThan(at);
      at = i;
    }
    expect(t).toContain("120 сделок");
    expect(t).toContain("Боятся переплатить");
    expect(t).toContain("с лёгкой иронией");
    expect(t).toContain("Давить сроками");
    expect(t).toContain("Сколько стоит работа риелтора?");
  });

  it("английский вариант - заголовки на английском, без названий сторонних сервисов", () => {
    const t = buildMemoryPortrait(profile(), "en");
    expect(t).toContain("2. Audience and its pains");
    expect(t).not.toMatch(/virale|chatplace/i);
  });

  it("только короткое тире и не длиннее предела", () => {
    const p = profile();
    p.summary = { text: "Раз — два — три ".repeat(2000), src: [] };
    const t = buildMemoryPortrait(p);
    expect(t).not.toMatch(/[—–]/);
    expect(t.length).toBeLessThanOrEqual(MEMORY_PORTRAIT_MAX);
  });

  it("clampPortrait: переводы строк остаются, длинное тире заменяется, предел держится", () => {
    expect(clampPortrait("a\r\nb — c")).toBe("a\nb - c");
    expect(clampPortrait("x".repeat(MEMORY_PORTRAIT_MAX + 50)).length).toBe(MEMORY_PORTRAIT_MAX);
    expect(clampPortrait(42)).toBe("");
  });

  it("строка для промпта OKI: начало портрета, пусто - ничего", () => {
    expect(memoryPortraitPromptLine("")).toBe("");
    const line = memoryPortraitPromptLine("а".repeat(5000));
    expect(line).toContain("База знаний о тебе");
    expect(line.length).toBeLessThan(2800);
  });

  it("счётчик «N из 10 000»", () => {
    expect(portraitCounter(3015).replace(/\s/g, " ")).toBe("3 015 из 10 000");
  });
});
