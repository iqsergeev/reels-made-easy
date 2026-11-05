import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PAY_METHOD_IDS, getPayMethod } from "./lava-methods";

// Offer (price) ID from lava.top for the "Хитрые Reels" product.
// Leave empty until the product exists in the lava.top account.
export const LAVA_OFFER_ID = "7eb343e3-a224-4563-a532-df08a27d6c51";

const inputSchema = z.object({
  email: z.string().trim().email().max(255),
  name: z.string().trim().min(1).max(256),
  origin: z.string().url().max(500),
  method: z.enum(PAY_METHOD_IDS).default("card_ru"),
});

export const createLavaInvoice = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }) => {
    const apiKey = process.env["LAVA_API_KEY"];
    if (!apiKey) return { ok: false as const, error: "Оплата временно недоступна" };
    if (!LAVA_OFFER_ID) return { ok: false as const, error: "Оплата скоро откроется" };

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
        offerId: LAVA_OFFER_ID,
        ...getPayMethod(data.method).lava,
        buyerLanguage: "RU",
        fullName: data.name,
        // lava.top accepts only HTTPS return links (skipped on local http).
        ...(origin.startsWith("https://")
          ? {
              successful_return_url: `${origin}/?payment=success`,
              failure_return_url: `${origin}/?payment=failed#buy`,
              cancel_return_url: `${origin}/#buy`,
            }
          : {}),
      }),
    });

    const body = (await res.json().catch(() => null)) as {
      paymentUrl?: string | null;
      error?: string;
    } | null;
    if (!res.ok || !body?.paymentUrl) {
      console.error("lava.top invoice error", res.status, JSON.stringify(body));
      // lava.top refuses the seller's own account email (and some invalid ones).
      if (body?.error?.toLowerCase().includes("email")) {
        return {
          ok: false as const,
          error: "С этой почтой оплатить нельзя. Укажи другую почту.",
        };
      }
      return { ok: false as const, error: "Не удалось создать оплату, попробуй ещё раз" };
    }
    return { ok: true as const, paymentUrl: body.paymentUrl };
  });
