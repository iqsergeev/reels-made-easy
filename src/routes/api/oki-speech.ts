import { createFileRoute } from "@tanstack/react-router";
import { OKI_TTS_TEXT_MAX, spokenText } from "@/lib/oki-voice";

export const Route = createFileRoute("/api/oki-speech")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest, consumeTtsChars, isOkiVoiceAvailable, readProfileOkiVoiceId, streamOkiSpeech } =
          await import("@/lib/oki-voice.server");
        const { resolveOkiVoiceId } = await import("@/lib/oki-voices");
        if (!(await isOkiVoiceAvailable())) return Response.json({ error: "unavailable" }, { status: 503 });
        const { createServerStageTimer } = await import("@/lib/oki-latency");
        const timer = createServerStageTimer();
        const auth = await authorizeOkiVoiceRequest(request);
        timer.mark("auth");
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });
        const { userCanOkiVoice } = await import("@/lib/oki-voice-access.server");
        if (!(await userCanOkiVoice(auth.userId))) return Response.json({ error: "subscription" }, { status: 403 });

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
        timer.mark("quota");
        if (!quota.ok) return Response.json({ error: "limit" }, { status: 429 });

        // Клиент всегда присылает выбранный голос - лишнее чтение профиля не держит озвучку.
        const saved = requestedVoice ? null : await readProfileOkiVoiceId(auth.userId);
        timer.mark("voice_prefs");
        const voiceId = resolveOkiVoiceId(requestedVoice ?? saved);
        const spoken = await streamOkiSpeech(text, voiceId, { userId: auth.userId });
        timer.mark("tts_headers");
        if (!spoken.ok) return Response.json({ error: spoken.error }, { status: spoken.status });
        const headers = new Headers(spoken.response.headers);
        headers.set("Server-Timing", timer.header());
        return new Response(spoken.response.body, { status: spoken.response.status, headers });
      },
    },
  },
});
