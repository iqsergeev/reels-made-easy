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
              // Реферальное начисление 50% (миграция 0023). Без миграции - тихо пропускаем.
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { error } = await supabaseAdmin.rpc("record_referral_earning", {
                p_email: paid.email,
                p_payment_id: paid.paymentId,
                p_event_type: paid.eventType,
                p_amount: paid.amount,
                p_currency: paid.currency,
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