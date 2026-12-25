import { describe, expect, it } from "vitest";
import {
  SLIDES_DEFAULT,
  SLIDES_MAX,
  docFromPlan,
  fallbackPlan,
  normalizeDoc,
  normalizePlan,
  type CarouselAnswers,
} from "@/lib/carousel";
import { applyCarouselStructure, carouselStructureRules, findSlideNumber, type SlideLayoutFields } from "@/lib/carousel-structure";
import { buildCarouselDocFromScript, parseOkiCarouselScript } from "@/lib/oki-carousel-script";
import { audienceUnpackPromptRule, isAudienceUnpackRequest } from "@/lib/oki-audience-principles";

const answers: CarouselAnswers = {
  topic: "Заявки из рилсов",
  angle: "checklist",
  slidesCount: SLIDES_DEFAULT,
  showUsername: false,
  username: "",
  showNumbers: true,
  ctaLast: true,
  notes: "",
};

describe("структура карусели", () => {
  it("по умолчанию 10 слайдов, максимум 12", () => {
    expect(SLIDES_DEFAULT).toBe(10);
    expect(SLIDES_MAX).toBe(12);
    expect(fallbackPlan(answers).slides).toHaveLength(10);
    expect(fallbackPlan({ ...answers, slidesCount: 12 }).slides).toHaveLength(12);
  });

  it("расставляет хук, акцентный второй слайд, призыв и ритм без трёх текстовых подряд", () => {
    const slides = applyCarouselStructure(
      Array.from({ length: 10 }, (_, i): { title: string; subtitle: string } & SlideLayoutFields => ({ title: "Слайд " + (i + 1), subtitle: "Одна мысль." })),
    );
    expect(slides[0]!.layout).toBe("hook");
    expect(slides[1]!.layout).toBe("accent");
    expect(slides[9]!.layout).toBe("cta");
    let run = 0;
    for (const s of slides.slice(2, 9)) {
      run = s.layout === "text" ? run + 1 : 0;
      expect(run).toBeLessThanOrEqual(2);
    }
  });

  it("цифровой слайд только с цифрой из текста, чек-лист и сравнение из строк", () => {
    expect(findSlideNumber({ title: "Потери", subtitle: "Без цифр" })).toBe("");
    const input: ({ title: string; subtitle: string } & SlideLayoutFields)[] = [
      { title: "Хук", subtitle: "" },
      { title: "Акцент", subtitle: "" },
      { title: "Цифра из кейса", subtitle: "", layout: "number" as const },
      { title: "40% заявок теряются", subtitle: "Ответ приходит поздно", layout: "number" as const },
      { title: "Проверь", subtitle: "- Хук\n- Профиль\n- Кодовое слово", layout: "checklist" as const },
      { title: "До и после", subtitle: "До: пиши в директ\nПосле: напиши ЗАЯВКА", layout: "compare" as const },
      { title: "Финал", subtitle: "" },
    ];
    const slides = applyCarouselStructure(input);
    expect(slides[2]!.layout).not.toBe("number");
    expect(slides[3]!.layout).toBe("number");
    expect(slides[3]!.bigNum).toBe("40%");
    expect(slides[4]!.items).toEqual(["Хук", "Профиль", "Кодовое слово"]);
    expect(slides[5]!.compare?.left).toBe("пиши в директ");
    expect(slides[5]!.compare?.rightLabel).toBe("После");
    expect(slides[5]!.subtitle).toBe("");
  });

  it("план и документ сохраняют макеты слайдов", () => {
    const plan = normalizePlan(
      {
        label: "заявки",
        cta: "Сохранить",
        caption: "Раз. Два. Три.",
        slides: [
          { title: "Хук", subtitle: "" },
          { title: "Акцент", subtitle: "" },
          { title: "30 заявок", subtitle: "За месяц", layout: "number", bigNum: "30" },
          { title: "Финал", subtitle: "" },
        ],
      },
      4,
    )!;
    const doc = docFromPlan(answers, plan, { palette: "night", font: "inter" });
    expect(doc.slides[2]!.layout).toBe("number");
    expect(doc.slides[2]!.bigNum).toBe("30");
    const again = normalizeDoc(JSON.parse(JSON.stringify(doc)))!;
    expect(again.slides[1]!.layout).toBe("accent");
    expect(again.slides[2]!.bigNum).toBe("30");
  });

  it("правила структуры без длинного тире и на «ты»", () => {
    const text = carouselStructureRules("ru").join("\n");
    expect(text).toContain("по умолчанию 10");
    expect(text).toContain("6 формул хука");
    expect(text).toContain("3-4 предложения");
    expect(text).not.toMatch(/[—–]/);
  });
});

describe("карусель из чата OKI", () => {
  const reply = [
    "Слайд 1 (хук)",
    "Почему рилсы не приводят заявки",
    "",
    "Слайд 2 (акцентный)",
    "3 причины, почему охваты есть, а заявок нет",
    "",
    "Слайд 3 (чек-лист)",
    "Проверь свою воронку",
    "- Хук обещает пользу",
    "- В профиле понятно, чем помогаешь",
    "",
    "Слайд 4 (призыв)",
    "Напиши слово ЗАЯВКА в комментариях",
    "",
    "Описание публикации",
    "Если рилсы дают охваты, но не заявки, проверь путь после просмотра. Напиши ЗАЯВКА в комментариях.",
    "",
    "Согласуем текст? Если ок - нажми «Создать карусель», и я соберу визуал.",
  ].join("\n");

  it("читает роли слайдов, описание публикации и не берёт строку согласования", () => {
    const p = parseOkiCarouselScript("сделай карусель", reply)!;
    expect(p.slides).toHaveLength(4);
    expect(p.slides[2]!.layout).toBe("checklist");
    expect(p.caption).toContain("проверь путь после просмотра");
    expect(p.caption).not.toContain("Согласуем");
    const doc = buildCarouselDocFromScript({ script: p, preset: "editorial", tool: "designer" });
    expect(doc.slides.map((s) => s.layout)).toEqual(["hook", "accent", "checklist", "cta"]);
    expect(doc.slides[2]!.items).toHaveLength(2);
  });
});

describe("принципы распаковки аудитории", () => {
  it("запрет выдумок, B2B/B2C, продукт вместо аудитории и формула сегментов", () => {
    const ru = audienceUnpackPromptRule("ru");
    expect(ru).toContain("Не сочиняй дословные цитаты");
    expect(ru).toContain("гипотезу");
    expect(ru).toContain("Для бизнеса");
    expect(ru).toContain("Продукт вместо аудитории");
    expect(ru).toContain("кто + ситуация + что уже пробовали + боль");
    expect(ru).toContain("с какого сегмента начать");
    expect(ru).not.toMatch(/[—–]/);
    expect(audienceUnpackPromptRule("en")).not.toMatch(/[—–]/);
    expect(isAudienceUnpackRequest("Составь портрет моей аудитории: боли, желания, возражения.")).toBe(true);
    expect(isAudienceUnpackRequest("Сделай хук про кофе")).toBe(false);
  });
});
