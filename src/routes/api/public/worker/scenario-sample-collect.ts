import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/scenario-sample-collect")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleScenarioSamplesWorker } =
          await import("@/lib/scenario-samples-worker.server");
        return handleScenarioSamplesWorker(request, "collect", process.env["RENDER_WORKER_TOKEN"]);
      },
    },
  },
});
