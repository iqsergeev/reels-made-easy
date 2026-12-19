import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SUPPORT_KINDS, SUPPORT_MESSAGE_MAX_CHARS } from "@/lib/support";

const postSchema = z.object({
  text: z.string().trim().min(1).max(SUPPORT_MESSAGE_MAX_CHARS),
  kind: z.enum(SUPPORT_KINDS).optional(),
  page: z.string().max(240).optional(),
  appVersion: z.string().max(40).optional(),
  userAgent: z.string().max(300).optional(),
  lang: z.enum(["ru", "en"]).optional(),
});

/** Чат поддержки в кабинете xreels.one: история (GET) и отправка сообщения (POST). */
export const Route = createFileRoute("/api/support/messages")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const { listUserSupportMessages } = await import("@/lib/support.server");
        const messages = await listUserSupportMessages(auth.userId);
        return Response.json({ ok: true, messages }, { headers: { "Cache-Control": "no-store" } });
      },
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        let raw: unknown;
        try {
          raw = await request.json();
        } catch {
          return Response.json({ error: "invalid_json" }, { status: 400 });
        }

        const parsed = postSchema.safeParse(raw);
        if (!parsed.success) {
          return Response.json({ error: "invalid_payload" }, { status: 400 });
        }

        const { handleSupportMessage } = await import("@/lib/support.server");
        const result = await handleSupportMessage({
          source: "cabinet",
          userId: auth.userId,
          text: parsed.data.text,
          hintKind: parsed.data.kind,
          page: parsed.data.page ?? null,
          appVersion: parsed.data.appVersion ?? null,
          userAgent: parsed.data.userAgent ?? request.headers.get("user-agent") ?? null,
          lang: parsed.data.lang ?? "ru",
        });

        return Response.json(
          {
            ok: true,
            ticketId: result.ticketId,
            userMessage: result.userMessage,
            assistantMessage: result.assistantMessage,
            kind: result.classification.kind,
            isObjectiveBug: result.classification.isObjectiveBug,
            escalated: result.escalated,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
