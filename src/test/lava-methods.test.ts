import { describe, expect, it } from "vitest";
import { getPayMethod } from "@/lib/lava-methods";

describe("lava.top payment methods", () => {
  it("Russian card pays 1 690 ₽ in rubles", () => {
    expect(getPayMethod("card_ru").price).toBe("1 690 ₽");
    expect(getPayMethod("card_ru").lava.currency).toBe("RUB");
  });
  it("СБП goes through PAY2ME in rubles", () => {
    expect(getPayMethod("sbp").lava).toEqual({ currency: "RUB", paymentProvider: "PAY2ME", paymentMethod: "SBP" });
  });
  it("PayPal is charged in dollars", () => {
    expect(getPayMethod("paypal").lava).toMatchObject({ currency: "USD", paymentProvider: "PAYPAL" });
  });
});
