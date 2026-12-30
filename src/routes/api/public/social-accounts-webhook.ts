import { createFileRoute } from "@tanstack/react-router";

/** События подключения соцсетей: отключение и повторное подключение аккаунта. */
export const Route = createFileRoute("/api/public/social-accounts-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleAccountWebhook } = await import("@/lib/social-disconnect.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const out = await handleAccountWebhook(request, {
          db: supabaseAdmin as unknown as { from(table: string): unknown },
          secret: process.env["SOCIAL_ACCOUNTS_WEBHOOK_SECRET"],
        });
        return new Response(JSON.stringify(out.body), {
          status: out.status,
          headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
        });
      },
    },
  },
});
