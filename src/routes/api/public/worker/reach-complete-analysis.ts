import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/reach-complete-analysis")({
  server: { handlers: {
    ANY: async ({ request }) => {
      const { handleReachWorker } = await import("@/lib/reach-worker.server");
      const { createReachWorkerStore } = await import("@/lib/reach-worker-store.server");
      return handleReachWorker(request, "reach-complete-analysis", {
        token: process.env["RENDER_WORKER_TOKEN"],
        store: () => createReachWorkerStore(),
      });
    },
  } },
});
