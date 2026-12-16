import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/daily-scripts")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { createDailyScriptCanaryHandler } = await import("@/lib/daily-script-canary.server");
        return createDailyScriptCanaryHandler()(request);
      },
    },
  },
});
