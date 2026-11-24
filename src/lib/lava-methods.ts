// Payment methods offered on the order form, mapped to lava.top invoice params.
// Prices must match the lava.top offer prices for each currency.
export const PAY_METHODS = [
  {
    id: "card_ru",
    label: "Карта РФ",
    hint: "МИР, Visa, Mastercard российских банков",
    labelEn: "Russian card",
    hintEn: "MIR, Visa, Mastercard issued by Russian banks",
    price: "1 590 ₽",
    lava: { currency: "RUB" },
  },
  {
    id: "sbp",
    label: "СБП",
    hint: "Через приложение банка",
    labelEn: "SBP",
    hintEn: "Russian fast payments via bank app",
    price: "1 590 ₽",
    lava: { currency: "RUB", paymentProvider: "PAY2ME", paymentMethod: "SBP" },
  },
  {
    id: "card_foreign",
    label: "Зарубежная карта",
    hint: "Карты иностранных банков",
    labelEn: "International card",
    hintEn: "Visa, Mastercard and other non-Russian cards",
    price: "$19.40",
    lava: { currency: "USD", paymentProvider: "UNLIMINT", paymentMethod: "CARD" },
  },
  {
    id: "apple_pay",
    label: "Apple Pay",
    hint: "С зарубежной картой",
    labelEn: "Apple Pay",
    hintEn: "With an international card",
    price: "$19.40",
    lava: { currency: "USD", paymentProvider: "UNLIMINT", paymentMethod: "APPLE_PAY" },
  },
  {
    id: "paypal",
    label: "PayPal",
    hint: "Оплата через аккаунт PayPal",
    labelEn: "PayPal",
    hintEn: "Pay with your PayPal account",
    price: "$19.40",
    lava: { currency: "USD", paymentProvider: "PAYPAL", paymentMethod: "PAYPAL" },
  },
] as const;

export type PayMethodId = (typeof PAY_METHODS)[number]["id"];

/**
 * Способы для подписок lava.top (основная подписка и доплата за аккаунт).
 * Подписки в lava.top оплачиваются только картой (₽, $, €) или PayPal: СБП
 * работает лишь для разовых покупок, на подписку lava.top отвечает ошибкой.
 */
export const SUBSCRIPTION_PAY_METHOD_IDS: readonly PayMethodId[] = ["card_ru", "card_foreign"];

export function isSubscriptionPayMethod(id: PayMethodId): boolean {
  return SUBSCRIPTION_PAY_METHOD_IDS.includes(id);
}
export const PAY_METHOD_IDS = PAY_METHODS.map((m) => m.id) as [PayMethodId, ...PayMethodId[]];

export function getPayMethod(id: PayMethodId) {
  return PAY_METHODS.find((m) => m.id === id)!;
}
