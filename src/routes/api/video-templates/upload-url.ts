import { createFileRoute } from "@tanstack/react-router";

/** Подписанная ссылка для загрузки исходного видео/аудио в 1-клик видео-шаблон. */
export const Route = createFileRoute("/api/video-templates/upload-url")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let body: { fileName?: string; kind?: "video" | "audio" } = {};
        try {
          body = (await request.json()) as { fileName?: string; kind?: "video" | "audio" };
        } catch {
          // defaults
        }
        try {
          const { createTemplateUploadUrl } = await import("@/lib/video-templates/queue.server");
          const result = await createTemplateUploadUrl(
            auth.userId,
            body.fileName ?? "source.mp4",
            body.kind === "audio" ? "audio" : "video",
          );
          return Response.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json(
            { ok: false, error: err instanceof Error ? err.message : "Upload URL error" },
            { status: 500 },
          );
        }
      },
    },
  },
});
