import { createFileRoute } from "@tanstack/react-router";

/** CRUD динамического каталога видеошаблонов: общие (is_admin) и личные (owner_user_id). */
export const Route = createFileRoute("/api/video-templates/catalog")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        try {
          const { listAvailableVideoTemplates } = await import("@/lib/video-templates/templates.server");
          const result = await listAvailableVideoTemplates(auth.userId);
          return Response.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json(
            { ok: false, error: err instanceof Error ? err.message : "Не удалось загрузить шаблоны" },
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
          return Response.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
        }

        const { createVideoTemplate } = await import("@/lib/video-templates/templates.server");
        const res = await createVideoTemplate(auth.userId, payload);
        if (!res.ok) return Response.json({ ok: false, error: res.error }, { status: res.status });
        return Response.json({ ok: true, template: res.template }, { headers: { "Cache-Control": "no-store" } });
      },
      PATCH: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let payload: unknown;
        try {
          payload = await request.json();
        } catch {
          return Response.json({ ok: false, error: "Некорректный JSON" }, { status: 400 });
        }

        const { updateVideoTemplate } = await import("@/lib/video-templates/templates.server");
        const res = await updateVideoTemplate(auth.userId, payload);
        if (!res.ok) return Response.json({ ok: false, error: res.error }, { status: res.status });
        return Response.json({ ok: true, template: res.template }, { headers: { "Cache-Control": "no-store" } });
      },
      DELETE: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const url = new URL(request.url);
        let id = url.searchParams.get("id") ?? "";
        if (!id) {
          try {
            const body = (await request.json()) as { id?: string };
            id = body.id ?? "";
          } catch {
            // empty
          }
        }
        const { deleteVideoTemplate } = await import("@/lib/video-templates/templates.server");
        const res = await deleteVideoTemplate(auth.userId, id);
        if (!res.ok) return Response.json({ ok: false, error: res.error }, { status: res.status });
        return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
