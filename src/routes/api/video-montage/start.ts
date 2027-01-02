import { createFileRoute } from "@tanstack/react-router";
import type { MontageBrief, MontageClipInput } from "@/lib/video-montage";

/** Запуск сборки «Монтаж из твоих видео» с предварительным списанием кредитов. */
export const Route = createFileRoute("/api/video-montage/start")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ ok: false, error: auth.error }, { status: auth.status });

        let body: { clips?: MontageClipInput[]; brief?: Partial<MontageBrief> } = {};
        try {
          body = (await request.json()) as { clips?: MontageClipInput[]; brief?: Partial<MontageBrief> };
        } catch {
          return Response.json({ ok: false, error: "Некорректный формат запроса" }, { status: 400 });
        }

        const { startVideoMontageJob } = await import("@/lib/video-montage.server");
        const res = await startVideoMontageJob({
          userId: auth.userId,
          clips: Array.isArray(body.clips) ? body.clips : [],
          brief: body.brief ?? {},
        });
        return Response.json(res, {
          status: res.ok ? 200 : 400,
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
  },
});
