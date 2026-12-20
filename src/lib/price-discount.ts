/**
 * Скидка на подписку - только отображение: зачёркнутая «старая» цена, бейдж и срок.
 * Реальная сумма в платёжке (lava-methods.ts, оферта) не меняется.
 * Всё настраивается здесь: множитель, тексты, дата окончания. После endsAt всё прячется само.
 */
export const PRICE_DISCOUNT = {
  /** Во сколько раз «старая» цена выше текущей (2 = зачёркнуто вдвое дороже, «скидка 50%»). */
  multiplier: 2,
  /** Конец акции: 31.12.2026 23:59 МСК. */
  endsAt: "2026-12-31T23:59:00+03:00",
  note: { ru: "Цена действует в декабре", en: "Price valid in December" },
  bannerTitle: { ru: "Скидка 50% на подписку xReels", en: "50% off the xReels subscription" },
  bannerButton: { ru: "Получить скидку", en: "Get the discount" },
} as const;

type L = "ru" | "en";

export function discountPercent(multiplier: number = PRICE_DISCOUNT.multiplier): number {
  return Math.round((1 - 1 / multiplier) * 100);
}

export function discountBadge(lang: L, multiplier: number = PRICE_DISCOUNT.multiplier): string {
  const p = discountPercent(multiplier);
  return lang === "en" ? `${p}% off` : `скидка ${p}%`;
}

/** Скидка ещё действует (до endsAt включительно). */
export function isDiscountActive(now: number | Date = Date.now()): boolean {
  const t = typeof now === "number" ? now : now.getTime();
  return t <= Date.parse(PRICE_DISCOUNT.endsAt);
}

/** «Старая» цена: «1 690 ₽» -> «3 380 ₽», «$19.40» -> «$38.80». Формат строки сохраняется. */
export function oldPrice(price: string, multiplier: number = PRICE_DISCOUNT.multiplier): string {
  const m = price.match(/^(\D*?)(\d(?:[\d\s\u00a0\u202f]*\d)?(?:[.,]\d+)?)(\D*)$/);
  if (!m) return price;
  const [, pre = "", num = "", post = ""] = m;
  const sep = /[.,]/.exec(num)?.[0];
  const clean = num.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  const value = Number(clean) * multiplier;
  if (!Number.isFinite(value)) return price;
  if (sep) {
    const decimals = (clean.split(".")[1] ?? "").length;
    return `${pre}${value.toFixed(decimals).replace(".", sep)}${post}`;
  }
  const grouped = String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${pre}${grouped}${post}`;
}
