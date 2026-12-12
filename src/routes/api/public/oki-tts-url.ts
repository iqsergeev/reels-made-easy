import { createFileRoute } from "@tanstack/react-router";

/**
 * Смена адреса сервера клона голоса OKI (1.416): туннель на ноутбуке меняет адрес, сервер сам сообщает новый,
 * подписываясь токеном OKI_TTS_TOKEN. Сайт пускает только https-туннели и проверяет, что по адресу отвечает клон.
 * Адрес живёт в памяти процесса; сервер клона повторяет сообщение раз в минуту.
 */
export const Route = createFileRoute("/api/public/oki-tts-url")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { sameToken, normalizeLocalVoiceUrl } = await import("@/lib/oki-local-voice");
        const { isAllowedCloneTunnelUrl, loadCloneVoiceToken, setReportedCloneUrl } = await import("@/lib/oki-clone-voice.server");
        const auth = request.headers.get("authorization") ?? "";
        const got = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
        const token = loadCloneVoiceToken();
        if (!token || !sameToken(got, token)) return Response.json({ error: "unauthorized" }, { status: 401 });

        let url = "";
        try {
          const body = (await request.json()) as { url?: unknown };
          url = typeof body.url === "string" ? body.url : "";
        } catch {
          return Response.json({ error: "bad_request" }, { status: 400 });
        }
        if (!isAllowedCloneTunnelUrl(url)) return Response.json({ error: "bad_url" }, { status: 400 });
        const clean = normalizeLocalVoiceUrl(url)!;
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 8000);
          const res = await fetch(`${clean}/health`, { signal: ctrl.signal });
          clearTimeout(t);
          const data = res.ok ? ((await res.json()) as { ok?: unknown; tts?: unknown }) : null;
          if (!data || data.ok !== true || typeof data.tts !== "string") return Response.json({ error: "unreachable" }, { status: 502 });
        } catch {
          return Response.json({ error: "unreachable" }, { status: 502 });
        }
        setReportedCloneUrl(clean);
        return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
