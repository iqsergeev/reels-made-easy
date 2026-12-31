import { createFileRoute } from "@tanstack/react-router";

/** OpenAPI-описание публичных машиночитаемых ресурсов xReels и точки MCP. */
export const Route = createFileRoute("/openapi.json")({
  server: {
    handlers: {
      GET: async () => {
        const { openApiJson } = await import("@/lib/product-facts");
        return Response.json(openApiJson(), {
          headers: { "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" },
        });
      },
    },
  },
});
