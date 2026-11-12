import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/complete")({
  server: { handlers: {
    ANY: async ({ request }) => {
      const { workerRequest } = await import("@/lib/render-worker-route.server");
      return workerRequest(request, "complete");
    },
  } },
});