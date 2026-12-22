import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAX_STITCH_VIDEOS } from "./video-subtitles";

const WordSchema = z.object({
  startSec: z.number().min(0),
  endSec: z.number().min(0),
  word: z.string().max(120),
});

const SegmentSchema = z.object({
  id: z.string().max(64),
  startSec: z.number().min(0),
  endSec: z.number().min(0),
  text: z.string().max(400),
  words: z.array(WordSchema).max(120).optional(),
});

const StitchInputSchema = z.object({
  contentIds: z.array(z.string().min(1).max(80)).min(1).max(MAX_STITCH_VIDEOS),
});

const RenderInputSchema = z.object({
  draftId: z.string().uuid(),
  segments: z.array(SegmentSchema).max(300),
  styleId: z.enum(["classic", "pill", "bold", "minimal"]).default("classic"),
  includeSubtitles: z.boolean().default(true),
  title: z.string().max(160).optional(),
});

export const stitchAndTranscribeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => StitchInputSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { stitchAndTranscribeVideos } = await import("./video-stitch.server");
    return stitchAndTranscribeVideos({
      userId: context.userId,
      contentIds: data.contentIds,
    });
  });

export const renderSubtitledVideoFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => RenderInputSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { renderSubtitledVideo } = await import("./video-stitch.server");
    return renderSubtitledVideo({
      userId: context.userId,
      draftId: data.draftId,
      segments: data.segments,
      styleId: data.styleId,
      includeSubtitles: data.includeSubtitles,
      title: data.title,
    });
  });
