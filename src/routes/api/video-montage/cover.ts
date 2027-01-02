import { createFileRoute } from "@tanstack/react-router";

/** Обложка 3:4 к готовому монтажу. */
export const Route = createFileRoute("/api/video-montage/cover")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok)
          return Response.json({ ok: false, error: auth.error }, { status: auth.status });

        let body: { jobId?: string; title?: string; frameSec?: number } = {};
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return Response.json(
            { ok: false, error: "Некорректный формат запроса" },
            { status: 400 },
          );
        }

        const { generateMontageCover } = await import("@/lib/video-montage-cover.server");
        const res = await generateMontageCover({
          userId: auth.userId,
          jobId: String(body.jobId ?? ""),
          title: body.title,
          frameSec: body.frameSec,
        });
        return Response.json(res, {
          status: res.ok ? 200 : 400,
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
  },
});
