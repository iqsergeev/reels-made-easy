import { createFileRoute } from "@tanstack/react-router";

/** MCP-сервер xReels (Streamable HTTP): подключается в ИИ-ассистента по URL и API-ключу. */
export const Route = createFileRoute("/mcp")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleMcpRequest } = await import("@/lib/mcp.server");
        return handleMcpRequest(request);
      },
    },
  },
});
