import { describe, expect, it } from "vitest";
import {
  CAROUSEL_CHAT_FORMATS,
  CAROUSEL_CHAT_TOOLS,
  buildCarouselDocFromScript,
  parseOkiCarouselScript,
} from "@/lib/oki-carousel-script";

const TEN_SLIDES_RU = [
  "Вот сценарий карусели на 10 слайдов:",
  "",
  "**Слайд 1 (Обложка):** Почему охваты падают — 10 ошибок в контенте",
  "Листай, чтобы проверить свой аккаунт.",
  "",
  "**Слайд 2:** Нет сильного хука в первой строке",
  "Зритель решает за 2 секунды, читать дальше или нет.",
  "",
  "**Слайд 3:** Слишком много текста на одном слайде",
  "Одна мысль - один слайд.",
  "",
  "**Слайд 4:** Разные шрифты и хаос в цветах",
  "Единый стиль удерживает внимание.",
  "",
  "**Слайд 5:** Говоришь про себя, а не про боль клиента",
  "Переводи факты в пользу для зрителя.",
  "",
  "**Слайд 6:** Нет примеров и конкретики",
  "Абстрактные советы не сохраняют.",
  "",
  "**Слайд 7:** Слабый визуальный ритм",
  "Чередуй крупные заголовки и короткие пояснения.",
  "",
  "**Слайд 8:** Забываешь про структуру истории",
  "От проблемы к простому решению.",
  "",
  "**Слайд 9:** Нет вывода перед финалом",
  "Подведи короткий итог в 2 строки.",
  "",
  "**Слайд 10 (Финал):** Сохрани этот чек-лист",
  "Напиши в комментариях, какую ошибку заметил у себя.",
  "",
  "**Подпись к посту:**",
  "Разбирай свои карусели по этим 10 пунктам и сохраняй пост, чтобы не потерять.",
].join("\n");

describe("parseOkiCarouselScript", () => {
  it("parses a 10-slide Russian carousel script and extracts caption with short dashes", () => {
    const parsed = parseOkiCarouselScript("Напиши сценарий карусели на 10 слайдов", TEN_SLIDES_RU);
    expect(parsed).not.toBeNull();
    expect(parsed!.slides).toHaveLength(10);
    expect(parsed!.slides[0]!.title).toBe("Почему охваты падают - 10 ошибок в контенте");
    expect(parsed!.slides[0]!.title).not.toContain("—");
    expect(parsed!.slides[9]!.title).toBe("Сохрани этот чек-лист");
    expect(parsed!.caption).toContain("Разбирай свои карусели по этим 10 пунктам");
  });

  it("parses an English carousel script", () => {
    const enReply = [
      "### Slide 1 (Cover): 4 habits that grow your reach",
      "Swipe to save.",
      "### Slide 2: Hook in the first line",
      "Keep it sharp and concrete.",
      "### Slide 3: One idea per slide",
      "Cut fluff so people keep swiping.",
      "### Slide 4: Save this post",
      "Drop a comment with your favorite tip.",
    ].join("\n");

    const parsed = parseOkiCarouselScript("Write an Instagram carousel script", enReply);
    expect(parsed).not.toBeNull();
    expect(parsed!.slides).toHaveLength(4);
    expect(parsed!.label).toBe("CAROUSEL");
    expect(parsed!.slides[0]!.title).toBe("4 habits that grow your reach");
  });

  it("supports numbered list fallback when the user explicitly asked for a carousel", () => {
    const reply = [
      "Вот структура карусели:",
      "1. Главная ошибка в продажах. Люди продают в лоб.",
      "2. Покажи результат клиента. Короткий кейс работает лучше.",
      "3. Дай один простой шаг. Чтобы человек мог применить сразу.",
      "4. Сохрани и напиши в директ.",
    ].join("\n");

    const parsed = parseOkiCarouselScript("Сделай карусель про продажи", reply);
    expect(parsed).not.toBeNull();
    expect(parsed!.slides).toHaveLength(4);
  });

  it("returns null for ordinary non-carousel OKI answers", () => {
    const reply = "Привет! Расскажи, какая у тебя ниша, и я помогу с идеями для контента.";
    expect(parseOkiCarouselScript("Привет", reply)).toBeNull();
  });

  it("builds a valid CarouselDoc with selected preset and defaults format to Post (4:5)", () => {
    const parsed = parseOkiCarouselScript("Карусель на 10 слайдов", TEN_SLIDES_RU)!;
    const doc = buildCarouselDocFromScript({
      script: parsed,
      preset: "dark-cinema",
      tool: "designer",
      username: "@alex.sergeev",
    });
    expect(doc.slides).toHaveLength(10);
    expect(doc.preset).toBe("dark-cinema");
    expect(doc.slides[0]!.username).toBe("@alex.sergeev");
    expect(CAROUSEL_CHAT_FORMATS[0]!.id).toBe("4:5");
    expect(CAROUSEL_CHAT_FORMATS[0]!.label.ru).toContain("Пост");
    expect(CAROUSEL_CHAT_TOOLS[0]!.id).toBe("designer");
  });
});
