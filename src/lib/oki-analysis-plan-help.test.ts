import { describe, expect, it } from "vitest";
import { okiAnalysisPlanHelp, type OkiAnalysisPlanCatalog } from "./oki-analysis-plan-help";

describe("помощь с подпиской после разбора", () => {
  it("сверяет цены с действующей формой, возвращая одну подписку", () => {
    expect(okiAnalysisPlanHelp("ru", false).offers).toEqual([
      expect.objectContaining({ id: "current_subscription", price: "1 690 ₽ в месяц" }),
    ]);
    expect(okiAnalysisPlanHelp("en", false).offers).toEqual([
      expect.objectContaining({ id: "current_subscription", price: "Price available at launch" }),
    ]);
    expect(okiAnalysisPlanHelp("ru", true)).toEqual({
      intro: expect.stringMatching(/уже активна/u),
      offers: [],
    });
  });

  it("не показывает будущие пакеты, пока их не включил каталог", () => {
    const offer = {
      id: "backings",
      availability: "staging",
      monthlyPrice: { ru: "1 690 ₽" },
    } as const;
    expect(
      okiAnalysisPlanHelp("ru", false, { mode: "two_packages", offers: [offer] }).offers,
    ).toEqual([]);
    expect(okiAnalysisPlanHelp("ru", false, { mode: "unavailable" }).offers).toEqual([]);
  });

  it("показывает только опубликованные пакеты и получает цену и кредиты из каталога", () => {
    const catalog: OkiAnalysisPlanCatalog = {
      mode: "two_packages",
      offers: [
        { id: "backings", availability: "published", monthlyPrice: { ru: "1 690 ₽" } },
        {
          id: "full",
          availability: "published",
          monthlyPrice: { ru: "4 990 ₽" },
          monthlyCredits: 2500,
        },
      ],
    };
    const ru = okiAnalysisPlanHelp("ru", false, catalog);
    expect(ru.offers).toEqual([
      {
        id: "backings",
        label: "Базовый",
        price: "1 690 ₽ в месяц",
        details: "Для роликов на основе твоих видео.",
      },
      {
        id: "full",
        label: "Полный доступ",
        price: "4 990 ₽ в месяц",
        details: expect.stringMatching(/2.500 кредитов в месяц/u),
      },
    ]);
    expect(okiAnalysisPlanHelp("en", false, catalog).offers.every((offer) => !offer.price)).toBe(
      true,
    );
    const stagedFull: OkiAnalysisPlanCatalog = {
      mode: "two_packages",
      offers: [catalog.offers[0]!, { ...catalog.offers[1]!, availability: "staging" }],
    };
    expect(okiAnalysisPlanHelp("ru", false, stagedFull).offers.map((offer) => offer.id)).toEqual([
      "backings",
    ]);
  });
});
