import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/cuts-complete")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleCutsWorker } = await import("@/lib/video-cuts-worker.server");
        const { createCutsWorkerStore, generateCutCaptions } =
          await import("@/lib/video-cuts-store.server");
        return handleCutsWorker(request, "cuts-complete", {
          token: process.env["RENDER_WORKER_TOKEN"],
          store: () => createCutsWorkerStore(),
          captions: generateCutCaptions,
        });
      },
    },
  },
});
