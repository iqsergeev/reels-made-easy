import { createFileRoute } from "@tanstack/react-router";

/** Статус задачи «Монтаж из твоих видео». */
export const Route = createFileRoute("/api/video-montage/status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ ok: false, error: auth.error }, { status: auth.status });

        const url = new URL(request.url);
        const jobId = url.searchParams.get("jobId") ?? "";
        const { getVideoMontageJob } = await import("@/lib/video-montage.server");
        const res = await getVideoMontageJob(auth.userId, jobId);
        return Response.json(res, {
          status: res.ok ? 200 : 404,
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
  },
});
