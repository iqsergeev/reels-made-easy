import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SLIDES_MAX, normalizeDoc, slidePngFileName } from "@/lib/carousel";

const renderAllSchema = z.object({
  doc: z.unknown(),
  aspect: z.enum(["3:4", "4:5", "1:1"]).optional(),
  backgrounds: z.array(z.string().max(8 * 1024 * 1024).nullable()).max(SLIDES_MAX).optional(),
  output: z.enum(["json", "zip"]).optional(),
});

export const Route = createFileRoute("/api/carousel/render")({
  server: {
    handlers: {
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

        const parsed = renderAllSchema.safeParse(raw);
        if (!parsed.success) return Response.json({ error: "invalid_payload" }, { status: 400 });

        const doc = normalizeDoc(parsed.data.doc);
        if (!doc) return Response.json({ error: "invalid_doc" }, { status: 400 });

        const { renderDocAllSlidesPng } = await import("@/lib/carousel-satori.server");
        const rendered = await renderDocAllSlidesPng(doc, {
          aspect: parsed.data.aspect ?? "3:4",
          backgrounds: parsed.data.backgrounds,
        });

        if (parsed.data.output === "zip") {
          const { makeZip } = await import("@/lib/carousel-export");
          const zip = makeZip(rendered.map((s, i) => ({ name: slidePngFileName(i), data: new Uint8Array(s.png) })));
          return new Response(new Uint8Array(zip), {
            status: 200,
            headers: {
              "Content-Type": "application/zip",
              "Content-Disposition": 'attachment; filename="carousel-png.zip"',
              "Cache-Control": "no-store",
            },
          });
        }

        return Response.json({
          ok: true,
          slides: rendered.map((s, i) => ({
            index: i,
            fileName: slidePngFileName(i),
            width: s.width,
            height: s.height,
            dataUrl: `data:image/png;base64,${s.png.toString("base64")}`,
          })),
        });
      },
    },
  },
});
