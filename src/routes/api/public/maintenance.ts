import { createFileRoute } from "@tanstack/react-router";

/** Флаг режима обслуживания для браузера (1.327). Только enabled и текст, без секретов. */
export const Route = createFileRoute("/api/public/maintenance")({
  server: {
    handlers: {
      GET: async () => {
        const { loadMaintenanceStatus } = await import("@/lib/maintenance.server");
        const status = await loadMaintenanceStatus();
        return Response.json(status, {
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
  },
});
