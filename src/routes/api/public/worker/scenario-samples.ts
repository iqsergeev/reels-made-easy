import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/scenario-samples")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleScenarioSamplesWorker } =
          await import("@/lib/scenario-samples-worker.server");
        return handleScenarioSamplesWorker(request, "next", process.env["RENDER_WORKER_TOKEN"]);
      },
    },
  },
});
