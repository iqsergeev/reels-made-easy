import { createFileRoute } from "@tanstack/react-router";

/** Машиночитаемое описание xReels: возможности, подписки, ссылки и MCP-сервер. */
export const Route = createFileRoute("/api/public/product.json")({
  server: {
    handlers: {
      GET: async () => {
        const { productJson } = await import("@/lib/product-facts");
        return Response.json(productJson(), {
          headers: {
            "cache-control": "public, max-age=3600",
            "access-control-allow-origin": "*",
            "x-robots-tag": "noindex",
          },
        });
      },
    },
  },
});
