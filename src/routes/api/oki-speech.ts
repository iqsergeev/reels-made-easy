import { createFileRoute } from "@tanstack/react-router";
import { OKI_TTS_TEXT_MAX } from "@/lib/oki-voice";

export const Route = createFileRoute("/api/oki-speech")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest, consumeTtsChars, isOkiVoiceConfigured, streamOkiSpeech } = await import(
          "@/lib/oki-voice.server"
        );
        if (!isOkiVoiceConfigured()) return Response.json({ error: "unavailable" }, { status: 503 });
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let text = "";
        try {
          const body = (await request.json()) as { text?: unknown };
          text = typeof body.text === "string" ? body.text : "";
        } catch {
          return Response.json({ error: "empty" }, { status: 400 });
        }
        if (!text.trim()) return Response.json({ error: "empty" }, { status: 400 });
        if (text.length > OKI_TTS_TEXT_MAX) text = text.slice(0, OKI_TTS_TEXT_MAX);

        const quota = await consumeTtsChars(auth.userId, text.trim().length);
        if (!quota.ok) return Response.json({ error: "limit" }, { status: 429 });

        const spoken = await streamOkiSpeech(text);
        if (!spoken.ok) return Response.json({ error: spoken.error }, { status: spoken.status });
        return spoken.response;
      },
    },
  },
});
