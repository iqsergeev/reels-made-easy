import { createFileRoute } from "@tanstack/react-router";
import { OKI_TTS_TEXT_MAX, spokenText } from "@/lib/oki-voice";

export const Route = createFileRoute("/api/oki-speech")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest, consumeTtsChars, isOkiVoiceConfigured, readProfileOkiVoiceId, streamOkiSpeech } =
          await import("@/lib/oki-voice.server");
        const { resolveOkiVoiceId } = await import("@/lib/oki-voices");
        if (!isOkiVoiceConfigured()) return Response.json({ error: "unavailable" }, { status: 503 });
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let text = "";
        let requestedVoice: string | undefined;
        try {
          const body = (await request.json()) as { text?: unknown; voiceId?: unknown };
          text = typeof body.text === "string" ? body.text : "";
          if (typeof body.voiceId === "string") requestedVoice = body.voiceId;
        } catch {
          return Response.json({ error: "empty" }, { status: 400 });
        }
        if (!text.trim()) return Response.json({ error: "empty" }, { status: 400 });
        if (text.length > OKI_TTS_TEXT_MAX) text = text.slice(0, OKI_TTS_TEXT_MAX);

        const toSpeak = spokenText(text);
        const quota = await consumeTtsChars(auth.userId, toSpeak.length, toSpeak);
        if (!quota.ok) return Response.json({ error: "limit" }, { status: 429 });

        const saved = await readProfileOkiVoiceId(auth.userId);
        const voiceId = resolveOkiVoiceId(requestedVoice ?? saved);
        const spoken = await streamOkiSpeech(text, voiceId);
        if (!spoken.ok) return Response.json({ error: spoken.error }, { status: spoken.status });
        return spoken.response;
      },
    },
  },
});
