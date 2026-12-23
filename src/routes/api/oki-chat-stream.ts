import { createFileRoute } from "@tanstack/react-router";
import { OKI_INPUT_MAX } from "@/lib/oki-input";
import { z } from "zod";

const turnSchema = z
  .object({
    id: z.string().max(80),
    at: z.number(),
    section: z.string().max(40).optional(),
    keep: z.boolean().optional(),
  })
  .optional();

export const Route = createFileRoute("/api/oki-chat-stream")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { authorizeOkiVoiceRequest } = await import("@/lib/oki-voice.server");
        const auth = await authorizeOkiVoiceRequest(request);
        if (!auth.ok) return Response.json({ error: auth.error }, { status: auth.status });

        const { answerHelp, contextSchema } = await import("@/lib/cabinet-help.functions");
        const bodySchema = z.object({
          question: z.string().trim().min(1).max(OKI_INPUT_MAX),
          context: contextSchema,
          turn: turnSchema,
          model: z.string().max(60).optional(),
        });

        let parsed: z.infer<typeof bodySchema>;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return Response.json({ error: "empty" }, { status: 400 });
        }

        const [{ saveHelpTurnFor }, { keepAlive }, { okiBlockText }, { resolveOkiReplyLang }] = await Promise.all([
          import("@/lib/onboarding-chat.functions"),
          import("@/lib/keep-alive.server"),
          import("@/lib/oki-gate"),
          import("@/lib/oki-reply-lang"),
        ]);

        const base = parsed.turn
          ? {
              id: parsed.turn.id,
              at: parsed.turn.at,
              user: parsed.question,
              ...(parsed.turn.section ? { section: parsed.turn.section } : {}),
            }
          : null;
        if (base && parsed.turn?.keep) await saveHelpTurnFor(auth.userId, base);

        const lang = resolveOkiReplyLang({ question: parsed.question, uiLang: parsed.context.lang ?? null });
        const encoder = new TextEncoder();

        const stream = new ReadableStream({
          async start(controller) {
            let closed = false;
            const safeEnqueue = (chunk: string) => {
              if (closed) return;
              try {
                controller.enqueue(encoder.encode(chunk));
              } catch {
                closed = true;
              }
            };
            const sendEvent = (ev: unknown) => safeEnqueue(`data: ${JSON.stringify(ev)}\n\n`);
            // Поддерживаем соединение живым, пока модель думает над первым токеном.
            const ping = setInterval(() => safeEnqueue(": ping\n\n"), 15_000);
            try {
              const res = await keepAlive(
                (async () => {
                  const r = await answerHelp(
                    { question: parsed.question, context: parsed.context, model: parsed.model },
                    auth.userId,
                    parsed.turn?.id ?? null,
                    (delta, text) => sendEvent({ type: "delta", delta, text }),
                  );
                  if (base && !r.ok && r.blocked) {
                    await saveHelpTurnFor(auth.userId, {
                      ...base,
                      answer: {
                        kind: "text",
                        text: okiBlockText(r.blocked, lang),
                        ...(r.account ? { billing: r.account } : {}),
                      },
                    });
                  }
                  if (base && r.ok && r.intent === "help") {
                    await saveHelpTurnFor(auth.userId, { ...base, answer: r.answer });
                  }
                  return r;
                })(),
              );
              sendEvent({ type: "done", ...res });
            } catch (err) {
              console.error("oki chat stream failed", err instanceof Error ? err.message : "error");
              sendEvent({ type: "done", ok: false, error: "unavailable" });
            } finally {
              clearInterval(ping);
              if (!closed) {
                closed = true;
                try {
                  controller.close();
                } catch {
                  /* уже закрыт */
                }
              }
            }
          },
        });

        return new Response(stream, {
          status: 200,
          headers: {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-store, no-transform",
            "X-Accel-Buffering": "no",
          },
        });
      },
    },
  },
});
