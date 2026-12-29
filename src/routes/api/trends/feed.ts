import { createFileRoute } from "@tanstack/react-router";

/** Лента роликов отслеживаемых аккаунтов с метриками outlier и скоростью набора. */
export const Route = createFileRoute("/api/trends/feed")({
  server: {
    handlers: {
      /** Разбор кадров, хука и темпа ролика из ленты. */
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });
        const body = (await request.json().catch(() => null)) as { url?: unknown; caption?: unknown; lang?: unknown; poll?: unknown } | null;
        const url = typeof body?.url === "string" ? body.url.slice(0, 500) : "";
        const caption = typeof body?.caption === "string" ? body.caption.slice(0, 800) : "";
        const lang = body?.lang === "en" ? "en" : "ru";
        const { breakdownTrendVideo } = await import("@/lib/trend-breakdown.server");
        const job = breakdownTrendVideo({ userId: auth.userId, url, caption, lang, poll: body?.poll === true });
        let timer: ReturnType<typeof setTimeout> | undefined;
        // Долгий разбор продолжается в фоне, клиент повторяет запрос и получает готовый результат.
        const out = await Promise.race([
          job,
          new Promise<{ ok: false; pending: true }>((resolve) => {
            timer = setTimeout(() => resolve({ ok: false, pending: true }), 40_000);
          }),
        ]).finally(() => clearTimeout(timer));
        return Response.json(out, { headers: { "Cache-Control": "no-store" } });
      },
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const url = new URL(request.url);
        const pick = (name: string, allowed: string[], fallback: string) => {
          const v = (url.searchParams.get(name) ?? "").trim().toLowerCase();
          return allowed.includes(v) ? v : fallback;
        };
        const platform = pick("platform", ["instagram", "tiktok"], "all");
        const sort = pick("sort", ["velocity", "views", "engagement", "recent"], "outlier");
        const scope = url.searchParams.get("scope") === "tracked" ? "tracked" : "global";
        const niche = (url.searchParams.get("niche") ?? "").trim().slice(0, 64);
        const language = pick("language", ["ru", "en"], "all");
        const period = pick("period", ["24h", "7d", "30d", "90d", "all"], scope === "tracked" ? "all" : "7d");
        const audienceTier = pick("audience_tier", ["micro", "mid", "macro", "mega"], "all");
        const duration = pick("duration", ["short", "medium", "long"], "all");
        const minOutlierRaw = (url.searchParams.get("min_outlier") ?? "").trim();
        const minOutlier = minOutlierRaw && Number.isFinite(Number(minOutlierRaw)) ? Math.min(100, Math.max(0, Number(minOutlierRaw))) : null;

        const qs = new URLSearchParams({
          user_id: auth.userId,
          platform,
          sort,
          scope,
          language,
          period,
          audience_tier: audienceTier,
          duration,
        });
        if (niche && niche !== "all") qs.set("niche", niche);
        if (minOutlier !== null) qs.set("min_outlier", String(minOutlier));

        const { trendsServiceRequest } = await import("@/lib/trends.server");
        const res = await trendsServiceRequest<{ ok: boolean; items: unknown[]; niches?: unknown[]; scope?: string; mode?: string; filters?: unknown }>(`/feed?${qs.toString()}`);
        if (!res.ok) {
          return Response.json({ ok: false, error: res.error }, { status: res.status });
        }
        const { applyTrendFeedQuery } = await import("@/lib/trends-feed");
        const upstream = (res.data.filters ?? {}) as { niche?: unknown };
        const items = applyTrendFeedQuery((res.data.items ?? []) as import("@/lib/trends.server").TrendFeedItem[], {
          platform,
          sort,
          niche: typeof upstream.niche === "string" ? upstream.niche : niche,
          language,
          period,
          audienceTier,
          duration,
          minOutlier,
        });
        return Response.json(
          { ok: true, items, niches: res.data.niches ?? [], scope: res.data.scope ?? "global", mode: res.data.mode ?? null, filters: res.data.filters ?? null },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
