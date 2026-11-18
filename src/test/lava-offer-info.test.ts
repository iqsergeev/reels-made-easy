import { describe, expect, it } from "vitest";
import { findOffers } from "@/lib/lava-offer-info.server";

const items = [
  { type: "PRODUCT", data: { id: "p1", title: "Доплата", type: "SUBSCRIPTION", offers: [
    { id: "o1", name: "Аккаунт", prices: [{ amount: 600, currency: "RUB", periodicity: "MONTHLY" }, { amount: 6, currency: "USD", periodicity: "MONTHLY" }] },
  ] } },
  { type: "PRODUCT", data: { id: "p2", offers: [{ id: "o2", prices: [] }] } },
];

describe("findOffers", () => {
  it("находит по id оффера", () => {
    const r = findOffers(items, "o1");
    expect(r).toHaveLength(1);
    expect(r[0]?.prices.map((p) => `${p.amount} ${p.currency}`)).toEqual(["600 RUB", "6 USD"]);
  });
  it("находит все офферы по id продукта", () => {
    expect(findOffers(items, "p2").map((o) => o.offerId)).toEqual(["o2"]);
  });
  it("чужой id - пусто", () => {
    expect(findOffers(items, "x")).toEqual([]);
  });
});
