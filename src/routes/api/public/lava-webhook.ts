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
              // Реферальное начисление: 20% только с первой оплаты (0087, пороги - referral-config.ts).
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { REFERRAL_CONFIG: c } = await import("@/lib/referral-config");
              const { error } = await supabaseAdmin.rpc("record_referral_first_payment", {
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