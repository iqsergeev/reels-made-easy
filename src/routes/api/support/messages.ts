import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  SUPPORT_ATTACHMENT_MAX_BYTES,
  SUPPORT_ATTACHMENT_MAX_COUNT,
  SUPPORT_KINDS,
  SUPPORT_MESSAGE_MAX_CHARS,
} from "@/lib/support";

const attachmentSchema = z.object({
  id: z.string().min(1).max(120),
  url: z.string().min(1).max(2048),
  storagePath: z.string().max(400).nullable().optional(),
  name: z.string().min(1).max(160),
  mimeType: z.string().min(1).max(80),
  sizeBytes: z.number().int().min(0).max(SUPPORT_ATTACHMENT_MAX_BYTES),
  caption: z.string().max(240).nullable().optional(),
});

const postSchema = z
  .object({
    text: z.string().trim().max(SUPPORT_MESSAGE_MAX_CHARS).default(""),
    kind: z.enum(SUPPORT_KINDS).optional(),
    ticketId: z.string().uuid().nullable().optional(),
    attachments: z.array(attachmentSchema).max(SUPPORT_ATTACHMENT_MAX_COUNT).optional(),
    page: z.string().max(240).optional(),
    appVersion: z.string().max(40).optional(),
    userAgent: z.string().max(300).optional(),
    lang: z.enum(["ru", "en"]).optional(),
  })
  .refine((v) => v.text.length > 0 || (v.attachments?.length ?? 0) > 0, {
    message: "text_or_attachment_required",
  });

/** Тикеты и сообщения поддержки в кабинете xreels.one: история (GET) и отправка (POST). */
export const Route = createFileRoute("/api/support/messages")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const url = new URL(request.url);
        const ticketId = url.searchParams.get("ticketId")?.trim() || null;

        if (ticketId) {
          const { listTicketMessages } = await import("@/lib/support.server");
          const data = await listTicketMessages(auth.userId, ticketId);
          if (!data.ticket) {
            return Response.json({ error: "ticket_not_found" }, { status: 404 });
          }
          return Response.json(
            { ok: true, ticket: data.ticket, messages: data.messages },
            { headers: { "Cache-Control": "no-store" } },
          );
        }

        const { listUserSupportMessages, listUserSupportTickets } = await import("@/lib/support.server");
        const [messages, tickets] = await Promise.all([
          listUserSupportMessages(auth.userId),
          listUserSupportTickets(auth.userId),
        ]);
        return Response.json(
          { ok: true, messages, tickets },
          { headers: { "Cache-Control": "no-store" } },
        );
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
          ticketId: parsed.data.ticketId ?? null,
          text: parsed.data.text,
          hintKind: parsed.data.kind,
          attachments: parsed.data.attachments,
          page: parsed.data.page ?? null,
          appVersion: parsed.data.appVersion ?? null,
          userAgent: parsed.data.userAgent ?? request.headers.get("user-agent") ?? null,
          lang: parsed.data.lang ?? "ru",
        });

        return Response.json(
          {
            ok: true,
            ticketId: result.ticketId,
            ticketNumber: result.ticketNumber,
            ticketStatus: result.ticketStatus,
            ticket: result.ticket,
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
