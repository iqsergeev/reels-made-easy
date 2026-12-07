import { createFileRoute } from "@tanstack/react-router";

/** /.well-known/oauth-protected-resource и oauth-authorization-server: discovery OAuth для MCP. */
export const Route = createFileRoute("/.well-known/$")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleWellKnown } = await import("@/lib/mcp-oauth.server");
        return handleWellKnown(request);
      },
    },
  },
});
