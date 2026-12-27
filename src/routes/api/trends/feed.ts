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
        const scope = url.searchParams.get("scope") ?? "global";
        const niche = (url.searchParams.get("niche") ?? "").trim().slice(0, 64);

        const qs = new URLSearchParams({
          user_id: auth.userId,
          platform: platform === "instagram" || platform === "tiktok" ? platform : "all",
          sort: sort === "velocity" || sort === "recent" ? sort : "outlier",
          scope: scope === "tracked" ? "tracked" : "global",
        });
        if (niche && niche !== "all") qs.set("niche", niche);

        const { trendsServiceRequest } = await import("@/lib/trends.server");
        const res = await trendsServiceRequest<{ ok: boolean; items: unknown[]; niches?: unknown[]; scope?: string }>(`/feed?${qs.toString()}`);
        if (!res.ok) {
          return Response.json({ ok: false, error: res.error }, { status: res.status });
        }
        return Response.json(
          { ok: true, items: res.data.items ?? [], niches: res.data.niches ?? [], scope: res.data.scope ?? "global" },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
