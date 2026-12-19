import { createFileRoute } from "@tanstack/react-router";
import { OKI_STT_AUDIO_MAX_BYTES } from "@/lib/oki-voice";
import { parseSttRequestId } from "@/lib/oki-stt-dedupe";

/**
 * Распознавание речи без base64 (1.423): тело запроса - сама запись (audio/webm, audio/mp4), номер запроса - в
 * заголовке X-Oki-Req. Ответ - тот же JSON, что у серверной функции. Повтор с тем же номером дублей не создаёт.
 */
export const Route = createFileRoute("/api/oki-stt")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest, isOkiVoiceAvailable, runOkiStt } = await import("@/lib/oki-voice.server");
        if (!(await isOkiVoiceAvailable())) return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ ok: false, error: auth.error }, { status: auth.status });
        const { userCanOkiVoice } = await import("@/lib/oki-voice-access.server");
        if (!(await userCanOkiVoice(auth.userId))) return Response.json({ ok: false, error: "subscription" }, { status: 403 });
        const declared = Number(request.headers.get("content-length") ?? 0);
        if (declared > OKI_STT_AUDIO_MAX_BYTES) return Response.json({ ok: false, error: "audio" }, { status: 413 });
        let bytes: Uint8Array;
        try {
          bytes = new Uint8Array(await request.arrayBuffer());
        } catch {
          return Response.json({ ok: false, error: "audio" }, { status: 400 });
        }
        if (bytes.byteLength === 0) return Response.json({ ok: false, error: "audio" }, { status: 400 });
        if (bytes.byteLength > OKI_STT_AUDIO_MAX_BYTES) return Response.json({ ok: false, error: "audio" }, { status: 413 });
        const mime = request.headers.get("content-type") ?? "audio/webm";
        const reqId = parseSttRequestId(request.headers.get("x-oki-req"));
        const res = await runOkiStt(auth.userId, reqId, bytes, mime);
        return Response.json(res, { status: 200, headers: { "Cache-Control": "no-store" } });
      },
    },
  },
});
