import { createFileRoute } from "@tanstack/react-router";

/** Список активных шаблонов «Повтори тренд» для авторизованного пользователя. */
export const Route = createFileRoute("/api/trends/templates")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const { trendsServiceRequest } = await import("@/lib/trends.server");
        const res = await trendsServiceRequest<{ ok: boolean; templates: unknown[] }>("/templates");
        if (!res.ok) {
          return Response.json({ ok: false, error: res.error }, { status: res.status });
        }
        const { sanitizeTrendTemplate } = await import("@/lib/trends-feed");
        const templates = ((res.data.templates ?? []) as import("@/lib/trends.server").TrendTemplate[]).map(sanitizeTrendTemplate);
        return Response.json(
          { ok: true, templates },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
