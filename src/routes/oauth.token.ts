import { createFileRoute } from "@tanstack/react-router";

/** OAuth 2.1 для MCP: /oauth/token. */
export const Route = createFileRoute("/oauth/token")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleToken } = await import("@/lib/mcp-oauth.server");
        return handleToken(request);
      },
    },
  },
});
