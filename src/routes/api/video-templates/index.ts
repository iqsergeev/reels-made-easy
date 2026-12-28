import { createFileRoute } from "@tanstack/react-router";

/** Каталог и валидатор JSON-шаблонов 1-клик монтажа для авторизованного пользователя. */
export const Route = createFileRoute("/api/video-templates/")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const { STARTER_VIDEO_TEMPLATES } = await import("@/lib/video-templates/schema");
        return Response.json(
          {
            ok: true,
            schema_version: 1,
            templates: STARTER_VIDEO_TEMPLATES,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
        }

        const { validateVideoTemplate } = await import("@/lib/video-templates/schema");
        const result = validateVideoTemplate(payload);
        if (!result.ok) {
          return Response.json({ ok: false, errors: result.errors }, { status: 400 });
        }
        return Response.json(
          { ok: true, template: result.template },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
