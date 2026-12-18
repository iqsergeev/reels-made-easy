import { it, expect } from "vitest";
import { manualPlanLinks, names } from "@/lib/manual-plans.server";
const productId = crypto.randomUUID(),
  basic = crypto.randomUUID(),
  full = crypto.randomUUID();
const env = {
  LAVA_MANUAL_PRODUCT_ID: productId,
  LAVA_BACKINGS_OFFER_ID: basic,
  LAVA_FULL_OFFER_ID: full,
  LAVA_MANUAL_SALES: "1",
  YAPING_ENABLED: "1",
};
const offer = (offerId: string, offerName: string, amount: number) => ({
  productId,
  offerId,
  offerName,
  productTitle: "xReels",
  productType: "SUBSCRIPTION",
  recurrent: null,
  prices: [{ amount, currency: "RUB", periodicity: "MONTHLY" }],
});
const items = [offer(basic, names.backings, 1690), offer(full, names.full, 4990)];
it("only displays checked monthly subscriptions", () => {
  expect(manualPlanLinks(items, env)).toEqual({
    backings: "https://app.lava.top/products/" + productId + "/" + basic,
    full: "https://app.lava.top/products/" + productId + "/" + full,
  });
  expect(manualPlanLinks([offer(basic, names.backings, 1590)], env)?.backings).toBeNull();
  expect(manualPlanLinks(items, { ...env, LAVA_MANUAL_SALES: "0" })).toBeNull();
  expect(manualPlanLinks(items, { ...env, LAVA_FULL_OFFER_ID: basic })).toBeNull();
  expect(
    manualPlanLinks(items, { ...env, LAVA_FULL_OFFER_ID: basic, LAVA_BACKINGS_OFFER_ID: full }),
  ).toEqual({ backings: null, full: null });
});
