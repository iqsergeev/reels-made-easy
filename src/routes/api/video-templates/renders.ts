import { createFileRoute } from "@tanstack/react-router";

/** Список сборок 1-клик видео-шаблонов и запуск новой сборки со списанием кредитов. */
export const Route = createFileRoute("/api/video-templates/renders")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        try {
          const { listUserTemplateRenders } = await import("@/lib/video-templates/queue.server");
          const items = await listUserTemplateRenders(auth.userId);
          return Response.json({ ok: true, items }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json(
            { ok: false, error: err instanceof Error ? err.message : "Failed to load renders" },
            { status: 500 },
          );
        }
      },
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
        }

        const { enqueueTemplateRender } = await import("@/lib/video-templates/queue.server");
        const res = await enqueueTemplateRender(auth.userId, payload);
        if (!res.ok) {
          return Response.json(
            { ok: false, error: res.error, ...("requiredCredits" in res ? { requiredCredits: res.requiredCredits } : {}) },
            { status: res.status },
          );
        }
        return Response.json(
          { ok: true, job: res.job, creditsBalance: res.creditsBalance },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
