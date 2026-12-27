import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/lava-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const { handleLavaWebhook } = await import("@/lib/lava-webhook.server");
          const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
          const { loadAddonConfig } = await import("@/lib/account-addons.server");
          const addonConfig = await loadAddonConfig(admin);
          return await handleLavaWebhook(request, {
            addonOfferName: addonConfig.offerName,
            manualTiers: true,
            productionOffers: {
              backings: process.env["LAVA_BACKINGS_OFFER_ID"],
              full: process.env["LAVA_FULL_OFFER_ID"],
            },
            recordPurchase: async (purchase) => {
              const { recordVerifiedProductionPurchase } = await import("@/lib/verified-purchase.server");
              return recordVerifiedProductionPurchase(admin, purchase);
            },
            applyAddon: async (addon) => {
              // Доплата за аккаунт (миграция 0039). Без миграции - это не доплата, как раньше.
              const { data, error } = await admin.rpc("apply_lava_addon", {
                ...addon,
                // The database accepts null currency; generated types mark it as required.
                p_currency: addon.p_currency as string,
              });
              if (error) {
                if (error.code === "PGRST202" || error.code === "42883") return "not_addon";
                throw new Error("Addon update failed");
              }
              return data as string | null;
            },
            creditTopupOffers: process.env,
            applyCreditTopup: async (grant) => {
              const { data, error } = await (admin as unknown as {
                rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }>;
              }).rpc("grant_lava_credit_topup", {
                p_email: grant.email,
                p_invoice_id: grant.invoiceId,
                p_offer_id: grant.offerId,
                p_offer_name: grant.offerName,
                p_pack_id: grant.packId,
                p_credits: grant.credits,
                p_amount: grant.amountRub,
                p_currency: grant.currency,
              });
              if (error) throw new Error("Credit topup grant failed");
              return data === null || data === undefined ? null : Number(data);
            },
            resolveAccountEmail: async (contractIds) => {
              const { resolveLavaBindingEmail } = await import("@/lib/lava-binding.server");
              const bound = await resolveLavaBindingEmail(admin, contractIds);
              return bound?.email ?? null;
            },
            webhookKey: process.env["LAVA_WEBHOOK_KEY"],
            apiKey: process.env["LAVA_API_KEY"],
            fetchInvoice: fetch,
            apply: async (update) => {
              // Called only after the webhook key and payload have been verified.
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { data, error } = await supabaseAdmin.rpc("apply_lava_subscription", update);
              if (error) throw new Error("Subscription update failed");
              return data;
            },
            onPaid: async (paid) => {
              // Реферальное начисление: базовая ставка с первой оплаты и каждого продления подписки (0116, пороги - referral-config.ts).
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { REFERRAL_CONFIG: c } = await import("@/lib/referral-config");
              const { data: rewardStatus, error } = await supabaseAdmin.rpc("record_referral_first_payment", {
                p_email: paid.email,
                p_payment_id: paid.paymentId,
                p_event_type: paid.eventType,
                p_amount: paid.amount,
                p_currency: paid.currency,
                p_paid_at: paid.paidAt,
                p_percent: c.rewardPercent,
                p_min_amount: c.minPaymentRub,
                p_hold_days: c.holdDays,
                p_payment_window_days: c.paymentWindowDays,
                p_max_day: c.maxRewardedPerReferrerPerDay,
                p_max_month: c.maxRewardedPerReferrerPerMonth,
              });
              if (error && error.code !== "PGRST202") throw new Error("Referral earning failed");
              // Начисление реально записано (первая оплата или продление) - уведомляем пригласившего.
              // Повтор вебхука получает "duplicate" и второго уведомления не шлёт.
              if (!error && (rewardStatus === "recorded" || rewardStatus === "recorded_review")) {
                try {
                  const { notifyReferralPaymentInBackground } = await import("@/lib/notifications.server");
                  notifyReferralPaymentInBackground(paid.paymentId);
                } catch {
                  console.error("referral payment notify failed");
                }
              }
            },
          });
        } catch {
          // Never log the payload, buyer email or authentication headers.
          console.error("lava.top webhook processing failed");
          return new Response("Processing failed", { status: 500 });
        }
      },
    },
  },
});