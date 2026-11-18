import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/public/worker/autopilot-refill")({
  server: { handlers: {
    ANY: async ({ request }) => {
      const { handleAutopilotRefillRequest } = await import("@/lib/autopilot-refill.server");
      return handleAutopilotRefillRequest(request, process.env["RENDER_WORKER_TOKEN"]);
    },
  } },
});
