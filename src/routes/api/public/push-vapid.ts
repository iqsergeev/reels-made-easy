import { createFileRoute } from "@tanstack/react-router";

/** Публичный VAPID-ключ для подписки браузера на Web Push. Приватный ключ сюда не попадает. */
export const Route = createFileRoute("/api/public/push-vapid")({
  server: {
    handlers: {
      GET: async () => {
        const { pushPublicKey } = await import("@/lib/push-subscriptions.server");
        const publicKey = pushPublicKey();
        return Response.json(
          { enabled: Boolean(publicKey), publicKey },
          { headers: { "cache-control": "no-store" } },
        );
      },
    },
  },
});
