import { createFileRoute } from "@tanstack/react-router";

/**
 * Самообновление адреса своего сервера голоса OKI (1.352).
 * Сервер голоса сам сообщает новый адрес туннеля, подписываясь своим токеном (LOCAL_VOICE_TOKEN).
 * Сайт проверяет адрес (только https-туннели), убеждается, что по нему отвечает наш сервер с тем же токеном,
 * и пишет адрес в Vault. Ключа service_role на сервере голоса нет.
 */
export const Route = createFileRoute("/api/public/oki-voice-url")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { isAllowedTunnelUrl, normalizeLocalVoiceUrl, sameToken } = await import("@/lib/oki-local-voice");
        const { loadLocalVoiceToken, saveLocalVoiceUrl } = await import("@/lib/oki-local-voice.server");
        const auth = request.headers.get("authorization") ?? "";
        const got = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
        const token = await loadLocalVoiceToken();
        if (!token || !sameToken(got, token)) return Response.json({ error: "unauthorized" }, { status: 401 });

        let url = "";
        try {
          const body = (await request.json()) as { url?: unknown };
          url = typeof body.url === "string" ? body.url : "";
        } catch {
          return Response.json({ error: "bad_request" }, { status: 400 });
        }
        if (!isAllowedTunnelUrl(url)) return Response.json({ error: "bad_url" }, { status: 400 });
        const clean = normalizeLocalVoiceUrl(url)!;

        // Проверка: по адресу отвечает наш сервер и принимает тот же токен.
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 8000);
          const res = await fetch(`${clean}/speakers`, { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal });
          clearTimeout(t);
          const data = res.ok ? ((await res.json()) as { speakers?: unknown }) : null;
          if (!data || !Array.isArray(data.speakers)) return Response.json({ error: "unreachable" }, { status: 502 });
        } catch {
          return Response.json({ error: "unreachable" }, { status: 502 });
        }
        if (!(await saveLocalVoiceUrl(clean))) return Response.json({ error: "save_failed" }, { status: 500 });
        return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
