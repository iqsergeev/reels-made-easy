import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/overlay-autogen")({
  server: {
    handlers: {
      ANY: async ({ request }) => {
        const { handleOverlayAutogenRequest } = await import("@/lib/overlay-autogen.server");
        return handleOverlayAutogenRequest(request, process.env["RENDER_WORKER_TOKEN"]);
      },
    },
  },
});
