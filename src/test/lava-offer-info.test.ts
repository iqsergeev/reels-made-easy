import { describe, expect, it, vi } from "vitest";
import { findOffers, loadLavaOffers } from "@/lib/lava-offer-info.server";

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

describe("loadLavaOffers", () => {
  const products = "https://gate.lava.top/api/v2/products";
  const page = (data: unknown) => Promise.resolve(Response.json(data));
  it("finds all matches across pages and does not follow response redirects", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockImplementationOnce(() => page({ items: [items[0]], nextPage: products + "?page=2" }))
      .mockImplementationOnce(() => page({ items: [items[1]], nextPage: null }));
    expect((await loadLavaOffers("test-key", "p2", fetcher)).map((offer) => offer.offerId)).toEqual(["o2"]);
    expect(fetcher.mock.calls.map(([url, opts]) => [String(url), opts?.redirect])).toEqual([
      [products + "?showAllSubscriptionPeriods=true", "error"],
      [products + "?page=2&showAllSubscriptionPeriods=true", "error"],
    ]);
  });
  it.each([
    "https://other.example/api/v2/products",
    products + "#fragment",
    "https://gate.lava.top/api/v2/invoices",
    "https://guest:pass@gate.lava.top/api/v2/products",
  ])("rejects untrusted next page %s before sending any request to it", async (nextPage) => {
    const fetcher = vi.fn<typeof fetch>(() => page({ items, nextPage }));
    await expect(loadLavaOffers("test-key", "o1", fetcher)).rejects.toThrow("Untrusted");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("does not accept an offer from a malformed or looping catalog", async () => {
    const fetcher = vi.fn<typeof fetch>(() => page({ items, nextPage: products }));
    await expect(loadLavaOffers("test-key", "o1", fetcher)).rejects.toThrow("Repeated");
    const broken = vi.fn<typeof fetch>(() => page({ items: {}, nextPage: null }));
    await expect(loadLavaOffers("test-key", "o1", broken)).rejects.toThrow("Invalid");
  });
  it("does not accept a matching offer if the rest of the catalog could not be checked", async () => {
    let n = 0;
    const fetcher = vi.fn<typeof fetch>(() => page({ items, nextPage: products + "?page=" + (++n) }));
    await expect(loadLavaOffers("test-key", "o1", fetcher)).rejects.toThrow("Incomplete");
    expect(fetcher).toHaveBeenCalledTimes(20);
  });
});
