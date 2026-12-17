import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PAY_METHOD_IDS, getPayMethod } from "./lava-methods";
import { createLavaInvoiceRequest } from "./lava-invoice.server";

// Existing one-off product. Monthly renewals are processed by existing Lava contracts
// and webhooks, not by issuing another invoice for the retired subscription offer.
export const LAVA_OFFER_ID = "7eb343e3-a224-4563-a532-df08a27d6c51";

const inputSchema = z.object({
  email: z.string().trim().email().max(255),
  name: z.string().trim().min(1).max(256),
  origin: z.string().url().max(500),
  method: z.enum(PAY_METHOD_IDS).default("card_ru"),
  kind: z.enum(["once", "subscription"]).default("once"),
});

type SiteInvoice =
  | { ok: true; paymentUrl: string; attempt: number | string; direct: boolean }
  | { ok: false; error: string; reason?: string };

export const createLavaInvoice = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<SiteInvoice> => {
    if (data.kind === "subscription") return { ok: false, error: "Оплата новой подписки пока не открыта" };
    const apiKey = process.env["LAVA_API_KEY"];
    if (!apiKey) return { ok: false, error: "Оплата временно недоступна" };
    const origin = new URL(data.origin).origin;
    const result = await createLavaInvoiceRequest(apiKey, {
      email: data.email,
      offerId: LAVA_OFFER_ID,
      ...getPayMethod(data.method).lava,
      buyerLanguage: "RU",
      fullName: data.name,
      ...(origin.startsWith("https://")
        ? {
            successful_return_url: `${origin}/?payment=success`,
            failure_return_url: `${origin}/?payment=failed#buy`,
            cancel_return_url: `${origin}/#buy`,
          }
        : {}),
    });
    if (!result.ok) return { ok: false, error: result.error, reason: result.reason };
    return { ok: true, paymentUrl: result.paymentUrl, attempt: result.attempt, direct: false };
  });
