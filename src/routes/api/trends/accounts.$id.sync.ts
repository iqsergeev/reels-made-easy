import { createFileRoute } from "@tanstack/react-router";

/** Ручной запуск обновления снимков отслеживаемого аккаунта. */
export const Route = createFileRoute("/api/trends/accounts/$id/sync")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const id = String(params.id ?? "").trim();
        if (!/^\d+$/.test(id)) {
          return Response.json({ ok: false, error: "invalid_id" }, { status: 400 });
        }

        const { trendsServiceRequest } = await import("@/lib/trends.server");
        const res = await trendsServiceRequest<{ ok: boolean; status?: string; synced_count?: number }>(
          `/accounts/${id}/sync`,
          { method: "POST", body: { user_id: auth.userId } },
        );
        if (!res.ok) {
          return Response.json({ ok: false, error: res.error }, { status: res.status });
        }
        return Response.json(
          {
            ok: true,
            status: res.data.status ?? "synced",
            synced_count: res.data.synced_count ?? 0,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
