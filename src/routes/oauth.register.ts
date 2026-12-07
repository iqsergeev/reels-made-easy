import { createFileRoute } from "@tanstack/react-router";

/** OAuth 2.1 для MCP: /oauth/register. */
export const Route = createFileRoute("/oauth/register")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleRegister } = await import("@/lib/mcp-oauth.server");
        return handleRegister(request);
      },
    },
  },
});
