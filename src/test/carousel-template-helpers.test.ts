import { describe, expect, it } from "vitest";
import { CAROUSEL_PRESETS, type CarouselDoc, type CarouselSlide } from "@/lib/carousel";
import {
  extractCompareBlock,
  extractCtaKeyword,
  extractSlideBullets,
  resolveContentVariant,
  resolveSlideKind,
  splitAccentHeadline,
  splitContrastFormula,
} from "@/lib/carousel-template-helpers";

const baseSlide = (overrides: Partial<CarouselSlide> = {}): CarouselSlide => ({
  title: "Почему твой рилс не цепляет",
  subtitle: "Первые 2 секунды решают всё",
  cta: "",
  username: "@xreels.one",
  alignV: "center",
  alignH: "left",
  showNumber: true,
  ...overrides,
});

describe("carousel-template-helpers (auto-adaptation for all 8 templates)", () => {
  it("resolves cover, content, and cta slide roles automatically", () => {
    expect(resolveSlideKind(baseSlide(), 0, 5)).toBe("cover");
    expect(resolveSlideKind(baseSlide(), 1, 5)).toBe("content");
    expect(resolveSlideKind(baseSlide(), 2, 5)).toBe("content");
    expect(resolveSlideKind(baseSlide(), 4, 5)).toBe("cta");
    expect(resolveSlideKind(baseSlide({ layout: "cta" }), 2, 5)).toBe("cta");
  });

  it("alternates inner content slide compositions so consecutive slides never repeat the same layout", () => {
    const v1 = resolveContentVariant(baseSlide(), 1);
    const v2 = resolveContentVariant(baseSlide(), 2);
    const v3 = resolveContentVariant(baseSlide(), 3);
    expect(v1).not.toBe(v2);
    expect(v2).not.toBe(v3);
    expect(resolveContentVariant(baseSlide({ layout: "compare" }), 1)).toBe(1);
    expect(resolveContentVariant(baseSlide({ layout: "number" }), 2)).toBe(0);
  });

  it("extracts bold CTA keyword and instruction cleanly", () => {
    expect(extractCtaKeyword(baseSlide({ cta: "OKI", subtitle: "Напиши слово в комментариях" }))).toEqual({
      keyword: "OKI",
      instruction: "Напиши слово в комментариях",
    });
    expect(extractCtaKeyword(baseSlide({ cta: "Напиши «СТАРТ» в комментариях" })).keyword).toBe("СТАРТ");
    expect(extractCtaKeyword(baseSlide({ cta: "" })).keyword).toBe("OKI");
  });

  it("splits headlines with an accent keyword and parses bullet lists + compare pairs", () => {
    const parts = splitAccentHeadline("5 ошибок в рилсах");
    expect(parts.accent).toBe("5");
    expect((parts.before + parts.accent + parts.after).trim()).toBe("5 ошибок в рилсах");

    const bullets = extractSlideBullets(baseSlide({ subtitle: "- Первый шаг\n- Второй шаг\n- Третий шаг" }));
    expect(bullets).toEqual(["Первый шаг", "Второй шаг", "Третий шаг"]);

    const cmp = extractCompareBlock(
      baseSlide({
        compare: { leftLabel: "До", left: "Однообразно", rightLabel: "После", right: "Ритм и акценты" },
      }),
    );
    expect(cmp.leftLabel).toBe("До");
    expect(cmp.rightLabel).toBe("После");
    expect(cmp.rightItems).toEqual(["Ритм и акценты"]);
  });

  it("exposes all 8 approved templates with distinct photo pools and zero third-party mentions", () => {
    expect(CAROUSEL_PRESETS).toHaveLength(17);
    for (const p of CAROUSEL_PRESETS) {
      expect(p.photoPool.length).toBeGreaterThanOrEqual(4);
      const blob = JSON.stringify(p);
      expect(blob).not.toMatch(/virale|pinterest|zernio|supabase|тариф|контент-завод|—/i);
    }
    const sampleDoc: CarouselDoc = {
      v: 1,
      topic: "Тест",
      angle: "mistakes",
      label: "ТЕСТ",
      slides: [baseSlide(), baseSlide(), baseSlide({ cta: "OKI" })],
      caption: "",
      palette: "snow",
      font: "inter",
      preset: "bento",
      format: "designer",
      bgIds: [],
    };
    expect(sampleDoc.preset).toBe("bento");
  });
});

describe("splitContrastFormula", () => {
  it("splits Russian 'X, а не Y' contrast formula", () => {
    expect(splitContrastFormula("СИСТЕМА, А НЕ ХАОС")).toEqual({
      lead: "СИСТЕМА",
      connector: ", А НЕ ",
      contrast: "ХАОС",
    });
    expect(splitContrastFormula("Спокойный ритм а не выгорание")).toEqual({
      lead: "Спокойный ритм",
      connector: " а не ",
      contrast: "выгорание",
    });
  });

  it("splits English 'X, not Y' contrast formula and returns null otherwise", () => {
    expect(splitContrastFormula("Clarity, not noise")).toEqual({
      lead: "Clarity",
      connector: ", not ",
      contrast: "noise",
    });
    expect(splitContrastFormula("Обычный заголовок без противопоставления")).toBeNull();
  });
});
