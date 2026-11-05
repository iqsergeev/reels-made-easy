// Payment methods offered on the order form, mapped to lava.top invoice params.
// Prices must match the lava.top offer prices for each currency.
export const PAY_METHODS = [
  {
    id: "card_ru",
    label: "Карта РФ",
    hint: "МИР, Visa, Mastercard российских банков",
    price: "1 590 ₽",
    lava: { currency: "RUB" },
  },
  {
    id: "sbp",
    label: "СБП",
    hint: "Через приложение банка",
    price: "1 590 ₽",
    lava: { currency: "RUB", paymentProvider: "PAY2ME", paymentMethod: "SBP" },
  },
  {
    id: "card_foreign",
    label: "Зарубежная карта",
    hint: "Карты иностранных банков",
    price: "$19.40",
    lava: { currency: "USD", paymentProvider: "UNLIMINT", paymentMethod: "CARD" },
  },
  {
    id: "apple_pay",
    label: "Apple Pay",
    hint: "С зарубежной картой",
    price: "$19.40",
    lava: { currency: "USD", paymentProvider: "UNLIMINT", paymentMethod: "APPLE_PAY" },
  },
  {
    id: "paypal",
    label: "PayPal",
    hint: "Оплата через аккаунт PayPal",
    price: "$19.40",
    lava: { currency: "USD", paymentProvider: "PAYPAL", paymentMethod: "PAYPAL" },
  },
] as const;

export type PayMethodId = (typeof PAY_METHODS)[number]["id"];
export const PAY_METHOD_IDS = PAY_METHODS.map((m) => m.id) as [PayMethodId, ...PayMethodId[]];

export function getPayMethod(id: PayMethodId) {
  return PAY_METHODS.find((m) => m.id === id)!;
}
