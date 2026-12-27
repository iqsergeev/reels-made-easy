import { createFileRoute } from "@tanstack/react-router";

/** Отслеживаемые аккаунты текущего пользователя (GET список, POST добавление). */
export const Route = createFileRoute("/api/trends/accounts")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const { trendsServiceRequest } = await import("@/lib/trends.server");
        const qs = new URLSearchParams({ user_id: auth.userId });
        const res = await trendsServiceRequest<{ ok: boolean; accounts: unknown[] }>(`/accounts?${qs.toString()}`);
        if (!res.ok) {
          return Response.json({ ok: false, error: res.error }, { status: res.status });
        }
        return Response.json(
          { ok: true, accounts: res.data.accounts ?? [] },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let body: { platform?: unknown; handle?: unknown; niche?: unknown } = {};
        try {
          body = (await request.json()) as { platform?: unknown; handle?: unknown; niche?: unknown };
        } catch {
          return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
        }
        const platform = String(body.platform ?? "").toLowerCase().trim();
        const handle = String(body.handle ?? "").trim();
        if (platform !== "instagram" && platform !== "tiktok") {
          return Response.json({ ok: false, error: "invalid_platform" }, { status: 400 });
        }
        if (!handle || handle.length > 256) {
          return Response.json({ ok: false, error: "invalid_handle" }, { status: 400 });
        }

        const { trendsServiceRequest } = await import("@/lib/trends.server");
        const res = await trendsServiceRequest<{ ok: boolean; account: unknown }>("/accounts", {
          method: "POST",
          body: {
            user_id: auth.userId,
            platform,
            handle,
            ...(typeof body.niche === "string" && body.niche.trim() ? { niche: body.niche.trim().slice(0, 64) } : {}),
          },
        });
        if (!res.ok) {
          return Response.json({ ok: false, error: res.error }, { status: res.status });
        }
        return Response.json(
          { ok: true, account: res.data.account },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
