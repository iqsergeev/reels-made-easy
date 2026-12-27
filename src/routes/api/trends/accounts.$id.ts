import { createFileRoute } from "@tanstack/react-router";

/** Удаление отслеживаемого аккаунта текущего пользователя. */
export const Route = createFileRoute("/api/trends/accounts/$id")({
  server: {
    handlers: {
      DELETE: async ({ request, params }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const id = String(params.id ?? "").trim();
        if (!/^\d+$/.test(id)) {
          return Response.json({ ok: false, error: "invalid_id" }, { status: 400 });
        }

        const { trendsServiceRequest } = await import("@/lib/trends.server");
        const qs = new URLSearchParams({ user_id: auth.userId });
        const res = await trendsServiceRequest<{ ok: boolean; deleted?: boolean }>(
          `/accounts/${id}?${qs.toString()}`,
          { method: "DELETE" },
        );
        if (!res.ok) {
          return Response.json({ ok: false, error: res.error }, { status: res.status });
        }
        return Response.json(
          { ok: true, deleted: true },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
