import { createFileRoute } from "@tanstack/react-router";

/** Временный диагностический маршрут: только булевы флаги и корзина длины, без значения ключа. */
export const Route = createFileRoute("/api/oki-voice-health")({
  server: {
    handlers: {
      GET: async () => {
        const { inspectOkiVoiceKeySources } = await import("@/lib/oki-voice.server");
        return Response.json(inspectOkiVoiceKeySources(), {
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
  },
});
