import { createFileRoute } from "@tanstack/react-router";

/** Проверка текста, уже вшитого в загруженное видео. */
export const Route = createFileRoute("/api/video-montage/detect-text")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok)
          return Response.json({ ok: false, error: auth.error }, { status: auth.status });

        let body: { storagePath?: unknown } = {};
        try {
          body = (await request.json()) as { storagePath?: unknown };
        } catch {
          return Response.json({ ok: false, error: "Некорректный запрос" }, { status: 400 });
        }
        const storagePath = typeof body.storagePath === "string" ? body.storagePath : "";
        if (!storagePath.startsWith(`${auth.userId}/montage/`) || storagePath.includes("..")) {
          return Response.json({ ok: false, error: "Недопустимый путь к видео" }, { status: 400 });
        }
        try {
          const { checkMontageSourceText } = await import("@/lib/video-montage.server");
          const sourceTextDetected = await checkMontageSourceText(auth.userId, storagePath);
          return Response.json(
            { ok: true, sourceTextDetected },
            { headers: { "Cache-Control": "no-store" } },
          );
        } catch {
          return Response.json(
            { ok: false, error: "Не удалось проверить текст в видео" },
            { status: 500 },
          );
        }
      },
    },
  },
});
