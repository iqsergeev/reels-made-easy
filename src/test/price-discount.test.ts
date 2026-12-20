import { describe, expect, it } from "vitest";
import {
  PRICE_DISCOUNT,
  discountBadge,
  discountPercent,
  isDiscountActive,
  oldPrice,
} from "@/lib/price-discount";
import { PAY_METHODS } from "@/lib/lava-methods";

describe("скидка на подписку (только отображение)", () => {
  it("старая цена вдвое выше текущей", () => {
    expect(oldPrice("1 690 ₽")).toBe("3 380 ₽");
    expect(oldPrice("$19.40")).toBe("$38.80");
    expect(oldPrice("1 690 ₽", 3)).toBe("5 070 ₽");
  });
  it("бейдж и процент считаются из множителя", () => {
    expect(discountPercent()).toBe(50);
    expect(discountBadge("ru")).toBe("скидка 50%");
    expect(discountBadge("en")).toBe("50% off");
  });
  it("после 31.12.2026 23:59 МСК скидка выключается сама", () => {
    expect(isDiscountActive(Date.parse("2026-12-07T12:00:00+03:00"))).toBe(true);
    expect(isDiscountActive(Date.parse("2026-12-31T23:59:00+03:00"))).toBe(true);
    expect(isDiscountActive(Date.parse("2027-01-01T00:00:00+03:00"))).toBe(false);
  });
  it("реальные цены платёжки не изменены", () => {
    const prices = PAY_METHODS.map((m) => m.price);
    expect(prices).toEqual(["1 690 ₽", "1 690 ₽", "$19.40", "$19.40", "$19.40"]);
  });
  it("тексты без длинного тире и без чужих названий", () => {
    const all = JSON.stringify(PRICE_DISCOUNT);
    expect(all).not.toMatch(/—|chatplace/i);
    expect(PRICE_DISCOUNT.note.ru).toBe("Цена действует в декабре");
  });
});
