import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PAY_METHOD_IDS, getPayMethod, isSubscriptionPayMethod } from "./lava-methods";
import { lavaInvoiceFailure } from "./lava-invoice-error";

// Offer (price) ID from lava.top for the one-off "Хитрые Reels" product.
export const LAVA_OFFER_ID = "7eb343e3-a224-4563-a532-df08a27d6c51";

// Offer ID of the monthly subscription level that opens the cabinet
// («Хитрые Reels — базовый доступ», 1 мес; цены в RUB, USD и EUR).
export const LAVA_SUBSCRIPTION_OFFER_ID = "16955fa8-73a0-461f-b956-9b37ddda6ef3";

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
    // СБП lava.top принимает только для разовых покупок - подписку им не оформить.
    if (subscription && !isSubscriptionPayMethod(data.method)) {
      return { ok: false as const, error: "Подписку можно оплатить только картой" };
    }
    const offerId = subscription ? LAVA_SUBSCRIPTION_OFFER_ID : LAVA_OFFER_ID;
    if (!offerId) return { ok: false as const, error: "Оплата скоро откроется" };

    const origin = new URL(data.origin).origin;
    const res = await fetch("https://gate.lava.top/api/v3/invoice", {
      method: "POST",
      headers: {
        "X-Api-Key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: data.email,
        offerId,
        ...getPayMethod(data.method).lava,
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
      }),
    }).catch(() => null);
    if (!res) {
      const failure = lavaInvoiceFailure("network", null);
      console.error("lava.top invoice error", failure.reason);
      return { ok: false as const, error: failure.error, reason: failure.reason };
    }

    const raw = await res.text().catch(() => "");
    let body: { paymentUrl?: string | null } | null = null;
    try {
      body = raw ? (JSON.parse(raw) as { paymentUrl?: string | null }) : null;
    } catch {
      body = null;
    }
    if (!res.ok || !body?.paymentUrl) {
      const failure = lavaInvoiceFailure(res.status, body ?? raw.slice(0, 300));
      console.error("lava.top invoice error", failure.reason);
      return { ok: false as const, error: failure.error, reason: failure.reason };
    }
    return { ok: true as const, paymentUrl: body.paymentUrl };
  });
