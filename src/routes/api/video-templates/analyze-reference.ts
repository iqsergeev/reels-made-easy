import { createFileRoute } from "@tanstack/react-router";

/** Авторазбор референсного видео в черновик 1-в-1 видеошаблона. */
export const Route = createFileRoute("/api/video-templates/analyze-reference")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
        }

        const { analyzeReferenceVideo } = await import("@/lib/video-templates/analyzer.server");
        const res = await analyzeReferenceVideo(auth.userId, payload);
        if (!res.ok) return Response.json({ ok: false, error: res.error }, { status: res.status });
        return Response.json({ ok: true, draft: res.draft }, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
