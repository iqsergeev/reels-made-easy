import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/lava-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const { handleLavaWebhook } = await import("@/lib/lava-webhook.server");
          return await handleLavaWebhook(request, {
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