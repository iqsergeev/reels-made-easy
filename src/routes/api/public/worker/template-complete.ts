import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/template-complete")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleTemplateWorker } = await import("@/lib/video-templates/queue.server");
        return handleTemplateWorker(request, "template-complete");
      },
    },
  },
});
