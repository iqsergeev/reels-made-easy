import { createFileRoute } from "@tanstack/react-router";
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { z } from "zod";

const bodySchema = z.object({
  question: z.string().trim().min(1).max(OKI_INPUT_MAX),
  context: z.object({
    section: z.string().min(1).max(40),
    calendarDay: z.string().nullable().optional(),
    scheduledCount: z.number().optional(),
    libraryReady: z.number().optional(),
    libraryArchive: z.number().optional(),
    socials: z.array(z.string()).optional(),
    autopilotOn: z.boolean().optional(),
    autopilotMode: z.string().nullable().optional(),
    lang: z.enum(["ru", "en"]).optional(),
  }),
  turn: z
    .object({
      id: z.string().max(80),
      at: z.number(),
      section: z.string().max(40).optional(),
      keep: z.boolean().optional(),
    })
    .optional(),
});

export const Route = createFileRoute("/api/oki-voice-answer")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest, isOkiVoiceAvailable } = await import("@/lib/oki-voice.server");
        if (!(await isOkiVoiceAvailable())) return Response.json({ error: "unavailable" }, { status: 503 });
        const authAt = Date.now();
        const auth = await authorizeOkiVoiceRequest(request);
        const authMs = Date.now() - authAt;
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });
        const { userCanOkiVoice } = await import("@/lib/oki-voice-access.server");
        if (!(await userCanOkiVoice(auth.userId))) return Response.json({ error: "subscription" }, { status: 403 });

        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return Response.json({ error: "empty" }, { status: 400 });
        }

        const { streamAnswerHelpVoice } = await import("@/lib/cabinet-help.functions");
        const { isHelpSection } = await import("@/lib/cabinet-help");
        if (!isHelpSection(parsed.context.section)) return Response.json({ error: "empty" }, { status: 400 });

        const { saveHelpTurnFor } = await import("@/lib/onboarding-chat.functions");
        const base = parsed.turn
          ? {
              id: parsed.turn.id,
              at: parsed.turn.at,
              user: parsed.question,
              ...(parsed.turn.section ? { section: parsed.turn.section } : {}),
            }
          : null;
        if (base && parsed.turn?.keep) await saveHelpTurnFor(auth.userId, base);

        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          async start(controller) {
            const send = (ev: unknown) => {
              const out =
                ev && typeof ev === "object" && (ev as { type?: string }).type === "timing"
                  ? { type: "timing", timing: { auth: authMs, ...((ev as { timing?: Record<string, number> }).timing ?? {}) } }
                  : ev;
              controller.enqueue(encoder.encode(`${JSON.stringify(out)}\n`));
            };
            try {
              await streamAnswerHelpVoice(
                { question: parsed.question, context: parsed.context as never },
                auth.userId,
                (ev) => {
                  send(ev);
                  if (base && ev.type === "done" && ev.ok && ev.intent === "help") {
                    void saveHelpTurnFor(auth.userId, { ...base, answer: ev.answer });
                  }
                  // Заглушка без подписки: сообщение остаётся в ленте с текстом заглушки.
                  if (base && ev.type === "done" && !ev.ok && ev.blocked) {
                    void saveHelpTurnFor(auth.userId, { ...base, answer: { kind: "text", text: ev.error } });
                  }
                },
              );
            } catch {
              send({ type: "done", ok: false, error: "unavailable" });
            } finally {
              controller.close();
            }
          },
        });
        return new Response(stream, {
          status: 200,
          headers: {
            "Content-Type": "application/x-ndjson; charset=utf-8",
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
