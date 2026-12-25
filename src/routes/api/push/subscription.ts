import { createFileRoute } from "@tanstack/react-router";

/**
 * Web Push подписки текущего пользователя.
 * GET ?endpoint=... - публичный VAPID-ключ и есть ли такая подписка.
 * POST { endpoint, keys: { p256dh, auth }, lang } - сохранить подписку.
 * DELETE { endpoint } - убрать подписку этого браузера.
 */
async function auth(request: Request) {
  const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
  return authorizeOkiVoiceRequest(request);
}

const noStore = { "cache-control": "no-store" };

export const Route = createFileRoute("/api/push/subscription")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const a = await auth(request);
        if (!a.ok) return Response.json({ error: a.error }, { status: a.status, headers: noStore });
        const store = await import("@/lib/push-subscriptions.server");
        const publicKey = store.pushPublicKey();
        const endpoint = new URL(request.url).searchParams.get("endpoint") ?? "";
        const subscribed = endpoint ? await store.hasPushSubscription(a.userId, endpoint) : false;
        return Response.json(
          { enabled: Boolean(publicKey), publicKey, subscribed },
          { headers: noStore },
        );
      },
      POST: async ({ request }) => {
        const a = await auth(request);
        if (!a.ok) return Response.json({ error: a.error }, { status: a.status, headers: noStore });
        const store = await import("@/lib/push-subscriptions.server");
        if (!store.pushPublicKey())
          return Response.json({ error: "not_configured" }, { status: 503, headers: noStore });
        const raw = await request.json().catch(() => null);
        const sub = store.parseSubscription(raw, request.headers.get("user-agent"));
        if (!sub)
          return Response.json(
            { error: "invalid_subscription" },
            { status: 400, headers: noStore },
          );
        const ok = await store.savePushSubscription(a.userId, sub);
        return Response.json({ ok }, { status: ok ? 200 : 500, headers: noStore });
      },
      DELETE: async ({ request }) => {
        const a = await auth(request);
        if (!a.ok) return Response.json({ error: a.error }, { status: a.status, headers: noStore });
        const store = await import("@/lib/push-subscriptions.server");
        const raw = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
        const endpoint = typeof raw?.endpoint === "string" ? raw.endpoint : "";
        if (!endpoint)
          return Response.json(
            { error: "invalid_subscription" },
            { status: 400, headers: noStore },
          );
        const ok = await store.removePushSubscription(a.userId, endpoint);
        return Response.json({ ok }, { status: ok ? 200 : 500, headers: noStore });
      },
    },
  },
});
