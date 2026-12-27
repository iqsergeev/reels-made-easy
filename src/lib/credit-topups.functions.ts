import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { CreditsSummary } from "./credits";
import {
  CREDIT_TOPUP_PACKS,
  configuredCreditTopupOfferId,
  creditTopupPackById,
  type CreditTopupPack,
  type CreditTopupPackId,
} from "./credit-topups";

export type CreditTopupPackView = CreditTopupPack & {
  available: boolean;
};

export type CreditTopupStatusResult =
  | {
      ok: true;
      credits: CreditsSummary;
      packs: CreditTopupPackView[];
    }
  | { ok: false };

const checkoutSchema = z.object({
  packId: z.enum(["pack_500", "pack_1000", "pack_2500", "pack_5000", "pack_10000"]),
  origin: z.string().url().max(500),
});

export type CreditTopupCheckoutResult =
  | { ok: true; paymentUrl: string }
  | { ok: false; reason: "not_configured" | "no_email" | "failed"; error?: string };

/** Список 4 пакетов докупки кредитов, их доступность по env и текущий баланс пользователя. */
export const getCreditTopupStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CreditTopupStatusResult> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { ensureUserCredits } = await import("./credits.server");
      const credits = await ensureUserCredits(supabaseAdmin as unknown as SupabaseClient, context.userId);
      const hasApiKey = Boolean(process.env["LAVA_API_KEY"]);
      const packs: CreditTopupPackView[] = CREDIT_TOPUP_PACKS.map((pack) => ({
        ...pack,
        available: hasApiKey && Boolean(configuredCreditTopupOfferId(pack.id, process.env)),
      }));
      return { ok: true, credits, packs };
    } catch (e) {
      console.error("getCreditTopupStatus", e instanceof Error ? e.message : e);
      return { ok: false };
    }
  });

/** Создать разовый счёт (ONE_TIME, RUB) на выбранный пакет докупки кредитов. */
export const createCreditTopupCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => checkoutSchema.parse(data))
  .handler(async ({ data, context }): Promise<CreditTopupCheckoutResult> => {
    const pack = creditTopupPackById(data.packId as CreditTopupPackId);
    if (!pack) return { ok: false, reason: "not_configured" };
    const apiKey = process.env["LAVA_API_KEY"];
    const offerId = configuredCreditTopupOfferId(pack.id, process.env);
    if (!apiKey || !offerId) {
      return { ok: false, reason: "not_configured" };
    }

    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { data: userData } = await admin.auth.admin.getUserById(context.userId);
    const email = userData.user?.email?.trim();
    if (!email) {
      return { ok: false, reason: "no_email", error: "Добавь почту в аккаунте перед оплатой" };
    }

    const origin = new URL(data.origin).origin;
    const { createLavaInvoiceRequest } = await import("./lava-invoice.server");
    const result = await createLavaInvoiceRequest(apiKey, {
      email,
      offerId,
      currency: "RUB",
      periodicity: "ONE_TIME",
      buyerLanguage: "RU",
      ...(origin.startsWith("https://")
        ? {
            successful_return_url: `${origin}/cabinet?payment=topup_success`,
            failure_return_url: `${origin}/cabinet?payment=topup_failed`,
            cancel_return_url: `${origin}/cabinet`,
          }
        : {}),
    });

    if (!result.ok) {
      return { ok: false, reason: "failed", error: result.error };
    }
    if (result.id) {
      const { saveLavaCheckoutBinding } = await import("./lava-binding.server");
      await saveLavaCheckoutBinding(admin as unknown as SupabaseClient, {
        invoiceId: result.id,
        userId: context.userId,
        accountEmail: email,
        kind: "credit_topup",
      });
    }
    return { ok: true, paymentUrl: result.paymentUrl };
  });
