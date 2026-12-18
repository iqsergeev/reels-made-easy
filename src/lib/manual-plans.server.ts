import { z } from "zod";
import type { LavaOfferInfo } from "./lava-offer-info.server";

export const names = { backings: "xReels - Базовый", full: "xReels - Полный доступ" };
export function manualPlanLinks(items: LavaOfferInfo[], env: Record<string, string | undefined>) {
  const product = env["LAVA_MANUAL_PRODUCT_ID"];
  const basic = env["LAVA_BACKINGS_OFFER_ID"],
    full = env["LAVA_FULL_OFFER_ID"];
  if (
    env["LAVA_MANUAL_SALES"] !== "1" ||
    env["YAPING_ENABLED"] !== "1" ||
    basic === full ||
    ![product, basic, full].every((id) => z.string().uuid().safeParse(id).success)
  )
    return null;
  function link(tier: keyof typeof names, id: string | undefined, amount: number) {
    const matches = items.filter(
      (o) =>
        o.productId === product &&
        o.offerId === id &&
        o.productType === "SUBSCRIPTION" &&
        o.offerName?.trim() === names[tier],
    );
    const prices = matches[0]?.prices.filter((p) => p.currency === "RUB");
    return matches.length === 1 &&
      prices?.length === 1 &&
      prices[0]?.periodicity === "MONTHLY" &&
      prices[0].amount === amount
      ? "https://app.lava.top/products/" + product + "/" + id
      : null;
  }
  return { backings: link("backings", basic, 1690), full: link("full", full, 4990) };
}
