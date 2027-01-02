import { createFileRoute } from "@tanstack/react-router";
import type { MontageBrief } from "@/lib/video-montage";

/** Постредактор готового монтажа без повторной загрузки клипов. */
export const Route = createFileRoute("/api/video-montage/reedit")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ ok: false, error: auth.error }, { status: auth.status });

        let body: {
          jobId?: string;
          briefPatch?: Partial<MontageBrief>;
          trimStartSec?: number;
          trimEndSec?: number | null;
        } = {};
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return Response.json({ ok: false, error: "Некорректный формат запроса" }, { status: 400 });
        }

        const { reeditVideoMontageJob } = await import("@/lib/video-montage.server");
        const res = await reeditVideoMontageJob({
          userId: auth.userId,
          jobId: String(body.jobId ?? ""),
          briefPatch: body.briefPatch ?? {},
          trimStartSec: body.trimStartSec,
          trimEndSec: body.trimEndSec,
        });
        return Response.json(res, {
          status: res.ok ? 200 : 400,
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
  },
});
