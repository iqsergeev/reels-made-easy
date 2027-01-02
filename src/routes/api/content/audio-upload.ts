import { createFileRoute } from "@tanstack/react-router";
import { AUDIO_UPLOAD_MAX_BYTES } from "@/lib/audio-refs.server";

/**
 * Прямая загрузка аудио-референса с сайта (/api/content/audio-upload).
 * Конвертирует .ogg / .m4a / .webm / .aac / .flac -> .mp3 (фолбэк .wav) через ffmpeg
 * и сохраняет в библиотеку audio-refs пользователя.
 */
export const Route = createFileRoute("/api/content/audio-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const contentLength = Number(request.headers.get("content-length") ?? "0");
        if (Number.isFinite(contentLength) && contentLength > AUDIO_UPLOAD_MAX_BYTES + 256 * 1024) {
          return Response.json({ error: "too_large" }, { status: 413 });
        }

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return Response.json({ error: "invalid_form_data" }, { status: 400 });
        }

        const file = form.get("file");
        if (!(file instanceof File)) {
          return Response.json({ error: "missing_file" }, { status: 400 });
        }
        if (file.size <= 0) {
          return Response.json({ error: "empty_file" }, { status: 400 });
        }
        if (file.size > AUDIO_UPLOAD_MAX_BYTES) {
          return Response.json({ error: "too_large" }, { status: 413 });
        }

        const { saveAudioReference } = await import("@/lib/audio-refs.server");
        const saved = await saveAudioReference(
          auth.userId,
          file,
          file.name || "audio",
          file.type || "",
        );
        if (!saved.ok) {
          const status = saved.error === "format" ? 400 : 500;
          return Response.json({ error: saved.error }, { status });
        }

        return Response.json(
          { ok: true, path: saved.path, ref: saved.ref, url: saved.url ?? null },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
