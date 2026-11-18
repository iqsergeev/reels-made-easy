import { createFileRoute } from "@tanstack/react-router";

// Только наши офферы: основная подписка и доплата за аккаунт автопубликации.
const ALLOWED = new Set([
  "16955fa8-73a0-461f-b956-9b37ddda6ef3",
  "cec0cfa6-6c23-494c-8c16-9d72c77e7ce0",
  "137fddd8-0d90-49aa-9a39-a6108e8ecc4d",
]);

export const Route = createFileRoute("/api/public/lava-offer")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const id = new URL(request.url).searchParams.get("id") ?? "";
        if (!ALLOWED.has(id)) return new Response("Not found", { status: 404 });
        const apiKey = process.env["LAVA_API_KEY"];
        if (!apiKey) return new Response("Not configured", { status: 503 });
        try {
          const { loadLavaOffers } = await import("@/lib/lava-offer-info.server");
          const offers = await loadLavaOffers(apiKey, id);
          return Response.json({ offers }, { headers: { "Cache-Control": "no-store" } });
        } catch (e) {
          console.error("lava offer check failed", e instanceof Error ? e.message : "error");
          return new Response("Lookup failed", { status: 502 });
        }
      },
    },
  },
});
