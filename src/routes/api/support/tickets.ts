import { createFileRoute } from "@tanstack/react-router";

/** Список тикетов поддержки авторизованного пользователя кабинета xreels.one. */
export const Route = createFileRoute("/api/support/tickets")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const { listUserSupportTickets } = await import("@/lib/support.server");
        const tickets = await listUserSupportTickets(auth.userId);
        return Response.json(
          { ok: true, tickets },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
