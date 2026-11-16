import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/reach-claim-analysis")({
  server: { handlers: {
    ANY: async ({ request }) => {
      const { handleReachWorker } = await import("@/lib/reach-worker.server");
      const { createReachWorkerStore } = await import("@/lib/reach-worker-store.server");
      return handleReachWorker(request, "reach-claim-analysis", {
        token: process.env["RENDER_WORKER_TOKEN"],
        store: () => createReachWorkerStore(),
      });
    },
  } },
});
