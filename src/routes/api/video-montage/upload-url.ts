import { createFileRoute } from "@tanstack/react-router";

/** Подписанная ссылка для загрузки исходного видео в «Монтаж из твоих видео». */
export const Route = createFileRoute("/api/video-montage/upload-url")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ ok: false, error: auth.error }, { status: auth.status });

        let body: { fileName?: string; batchId?: string } = {};
        try {
          body = (await request.json()) as { fileName?: string; batchId?: string };
        } catch {
          // defaults
        }
        try {
          const { createMontageUploadUrl } = await import("@/lib/video-montage.server");
          const result = await createMontageUploadUrl(auth.userId, body.fileName ?? "clip.mp4", body.batchId);
          return Response.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
        } catch (err) {
          return Response.json(
            { ok: false, error: err instanceof Error ? err.message : "Ошибка подготовки загрузки" },
            { status: 500 },
          );
        }
      },
    },
  },
});
