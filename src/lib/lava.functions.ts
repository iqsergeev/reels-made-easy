import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PAY_METHOD_IDS, getPayMethod, isSubscriptionPayMethod } from "./lava-methods";
import { createLavaInvoiceRequest } from "./lava-invoice.server";

// Offer (price) ID from lava.top for the one-off "Хитрые Reels" product.
export const LAVA_OFFER_ID = "7eb343e3-a224-4563-a532-df08a27d6c51";

// Offer ID of the monthly subscription level that opens the cabinet
// («Хитрые Reels — базовый доступ», 1 мес; цены в RUB, USD и EUR).
export const LAVA_SUBSCRIPTION_OFFER_ID = "16955fa8-73a0-461f-b956-9b37ddda6ef3";

// Продукт подписки в lava.top: публичная страница оплаты, если API счёта отвечает 5xx.
export const LAVA_SUBSCRIPTION_PRODUCT_ID = "cec0cfa6-6c23-494c-8c16-9d72c77e7ce0";
export const LAVA_SUBSCRIPTION_PAGE = `https://app.lava.top/products/${LAVA_SUBSCRIPTION_PRODUCT_ID}/${LAVA_SUBSCRIPTION_OFFER_ID}`;

const inputSchema = z.object({
  email: z.string().trim().email().max(255),
  name: z.string().trim().min(1).max(256),
  origin: z.string().url().max(500),
  method: z.enum(PAY_METHOD_IDS).default("card_ru"),
  // "once" — разовый продукт с лендинга, "subscription" — месячный доступ к кабинету
  kind: z.enum(["once", "subscription"]).default("once"),
});

export const createLavaInvoice = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }) => {
    const apiKey = process.env["LAVA_API_KEY"];
    if (!apiKey) return { ok: false as const, error: "Оплата временно недоступна" };
    const subscription = data.kind === "subscription";
    if (subscription && process.env["XREELS_BILLING_V2_RELEASE_MODE"] === "sandbox") {
      const { resolveAppBillingRelease } = await import("./billing-v2-release.server");
      const decision = await resolveAppBillingRelease({ email: data.email });
      if (decision.kind !== "legacy")
        return { ok: false as const, error: "Оплата временно недоступна" };
    }
    // СБП lava.top принимает только для разовых покупок - подписку им не оформить.
    if (subscription && !isSubscriptionPayMethod(data.method)) {
      return { ok: false as const, error: "Подписку можно оплатить только картой" };
    }
    const offerId = subscription ? LAVA_SUBSCRIPTION_OFFER_ID : LAVA_OFFER_ID;
    if (!offerId) return { ok: false as const, error: "Оплата скоро откроется" };

    const origin = new URL(data.origin).origin;
    const method = getPayMethod(data.method).lava;
    const result = await createLavaInvoiceRequest(apiKey, {
      email: data.email,
      offerId,
      ...method,
      ...(subscription ? { periodicity: "MONTHLY" } : {}),
      buyerLanguage: "RU",
      fullName: data.name,
      // lava.top accepts only HTTPS return links (skipped on local http).
      ...(origin.startsWith("https://")
        ? {
            successful_return_url: subscription
              ? `${origin}/cabinet?payment=success`
              : `${origin}/?payment=success`,
            failure_return_url: subscription
              ? `${origin}/cabinet?payment=failed`
              : `${origin}/?payment=failed#buy`,
            cancel_return_url: subscription ? `${origin}/cabinet` : `${origin}/#buy`,
          }
        : {}),
    });
    if (!result.ok) {
      // lava.top с 25.11.2026 отвечает на счёт подписки 500 K0000 «Something went wrong»,
      // а публичная страница того же оффера работает. Подписку вебхук привязывает по почте
      // покупателя, поэтому ведём на страницу оффера и просим указать ту же почту.
      if (subscription && result.reason.includes("lava 5")) {
        return { ok: true as const, paymentUrl: LAVA_SUBSCRIPTION_PAGE, direct: true as const, reason: result.reason };
      }
      return { ok: false as const, error: result.error, reason: result.reason };
    }
    return { ok: true as const, paymentUrl: result.paymentUrl, attempt: result.attempt, direct: false as const };
  });
