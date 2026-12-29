import type { PublicCreditsPricingPayload, PublicPricingCategoryId } from "./credits-pricing-catalog";

export type CreditsMinPrices = Partial<Record<"image" | "video" | "avatar" | "oki", number>>;

const MAP: Record<PublicPricingCategoryId, keyof CreditsMinPrices> = {
  image: "image",
  video: "video",
  avatar: "avatar",
  assistant: "oki",
};

/** Минимальная цена каждой категории из единой таблицы прайса. */
export function creditsMinPrices(payload: Pick<PublicCreditsPricingPayload, "categories">): CreditsMinPrices {
  const out: CreditsMinPrices = {};
  for (const category of payload.categories ?? []) {
    const key = MAP[category.id];
    if (!key) continue;
    const values = (category.items ?? [])
      .filter((item) => category.id !== "video" || typeof item.exampleDurationSec === "number")
      .map((item) => item.creditsPerUnit)
      .filter((n) => Number.isFinite(n) && n > 0);
    if (values.length) out[key] = Math.min(...values);
  }
  return out;
}

export function formatMinCredits(n: number, lang: "ru" | "en"): string {
  if (lang === "en") return `from ${n} ${n === 1 ? "credit" : "credits"}`;
  const one = n % 10 === 1 && n % 100 !== 11;
  return `от ${n} ${one ? "кредита" : "кредитов"}`;
}
