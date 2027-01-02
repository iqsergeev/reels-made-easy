import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { CAROUSEL_PRESET_IDS, FONT_ORDER, PALETTE_ORDER, SLIDES_MAX, normalizeDoc, normalizeSlide, slidePngFileName, type CarouselPresetId, type FontId, type PaletteId } from "@/lib/carousel";

const docPayloadSchema = z.object({
  doc: z.record(z.string(), z.unknown()),
  index: z.number().int().min(0).max(SLIDES_MAX - 1).default(0),
  aspect: z.enum(["3:4", "4:5", "1:1"]).optional(),
  slideKind: z.enum(["cover", "content", "cta"]).optional(),
  backgroundUrl: z.string().max(8 * 1024 * 1024).nullable().optional(),
  responseType: z.enum(["png", "base64"]).optional(),
});

const singleSlidePayloadSchema = z.object({
  slide: z.record(z.string(), z.unknown()),
  index: z.number().int().min(0).max(SLIDES_MAX - 1).default(0),
  total: z.number().int().min(1).max(SLIDES_MAX).default(1),
  label: z.string().max(40).optional(),
  palette: z.enum(PALETTE_ORDER as [PaletteId, ...PaletteId[]]).optional(),
  font: z.enum(FONT_ORDER as [FontId, ...FontId[]]).optional(),
  preset: z.enum(CAROUSEL_PRESET_IDS as unknown as [CarouselPresetId, ...CarouselPresetId[]]).optional(),
  aspect: z.enum(["3:4", "4:5", "1:1"]).optional(),
  slideKind: z.enum(["cover", "content", "cta"]).optional(),
  backgroundUrl: z.string().max(8 * 1024 * 1024).nullable().optional(),
  responseType: z.enum(["png", "base64"]).optional(),
});

export const Route = createFileRoute("/api/carousel/render-slide")({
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

        const { renderCarouselSlidePng, renderDocSlidePng } = await import("@/lib/carousel-satori.server");

        const docParsed = docPayloadSchema.safeParse(raw);
        let rendered;
        let idx = 0;
        let responseType: "png" | "base64" = "png";

        if (docParsed.success) {
          const body = docParsed.data;
          idx = body.index;
          responseType = body.responseType ?? "png";
          const doc = normalizeDoc(body.doc);
          if (!doc || !doc.slides[idx]) return Response.json({ error: "invalid_doc" }, { status: 400 });
          rendered = await renderDocSlidePng(doc, idx, {
            aspect: body.aspect ?? "3:4",
            slideKind: body.slideKind,
            backgroundUrl: body.backgroundUrl ?? null,
          });
        } else {
          const singleParsed = singleSlidePayloadSchema.safeParse(raw);
          if (!singleParsed.success) return Response.json({ error: "invalid_payload" }, { status: 400 });
          const body = singleParsed.data;
          idx = body.index;
          responseType = body.responseType ?? "png";
          rendered = await renderCarouselSlidePng({
            slide: normalizeSlide(body.slide),
            index: idx,
            total: Math.max(body.total, idx + 1),
            label: body.label ?? "",
            palette: body.palette ?? "night",
            font: body.font ?? "inter",
            preset: body.preset,
            aspect: body.aspect ?? "3:4",
            slideKind: body.slideKind,
            backgroundUrl: body.backgroundUrl ?? null,
          });
        }

        const fileName = slidePngFileName(idx);
        if (responseType === "base64") {
          return Response.json({
            ok: true,
            fileName,
            width: rendered.width,
            height: rendered.height,
            dataUrl: `data:image/png;base64,${rendered.png.toString("base64")}`,
          });
        }

        return new Response(new Uint8Array(rendered.png), {
          status: 200,
          headers: {
            "Content-Type": "image/png",
            "Content-Disposition": `inline; filename="${fileName}"`,
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
