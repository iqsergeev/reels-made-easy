import { createFileRoute } from "@tanstack/react-router";

/** Лента роликов отслеживаемых аккаунтов с метриками outlier и скоростью набора. */
export const Route = createFileRoute("/api/trends/feed")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const url = new URL(request.url);
        const platform = url.searchParams.get("platform") ?? "all";
        const sort = url.searchParams.get("sort") ?? "outlier";

        const qs = new URLSearchParams({
          user_id: auth.userId,
          platform: platform === "instagram" || platform === "tiktok" ? platform : "all",
          sort: sort === "velocity" || sort === "recent" ? sort : "outlier",
        });

        const { trendsServiceRequest } = await import("@/lib/trends.server");
        const res = await trendsServiceRequest<{ ok: boolean; items: unknown[] }>(`/feed?${qs.toString()}`);
        if (!res.ok) {
          return Response.json({ ok: false, error: res.error }, { status: res.status });
        }
        return Response.json(
          { ok: true, items: res.data.items ?? [] },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
