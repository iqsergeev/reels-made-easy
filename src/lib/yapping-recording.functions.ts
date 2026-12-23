import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { POSTER_MAX_BYTES } from "./reel-poster";
import { YAPPING_ASPECT_RATIOS, YAPPING_RECORDING_MAX_BYTES, YAPPING_RECORDING_MIMES } from "./yapping-recording";

export const beginYappingRecordingUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(),
    mime: z.enum(YAPPING_RECORDING_MIMES),
    size: z.number().int().min(16).max(YAPPING_RECORDING_MAX_BYTES),
  }).strict().parse(input))
  .handler(async ({ context, data }) =>
    (await import("./yapping-recording.server")).beginYappingRecording(context.userId, data));

export const finishYappingRecordingUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(),
    aspect: z.enum(YAPPING_ASPECT_RATIOS).optional(),
  }).strict().parse(input))
  .handler(async ({ context, data }) =>
    (await import("./yapping-recording.server")).finalizeYappingRecording(context.userId, data.id, undefined, data.aspect));

export const saveYappingRecordingPoster = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    id: z.string().uuid(),
    dataUrl: z.string().min(100).max(Math.ceil((POSTER_MAX_BYTES * 4) / 3) + 64),
  }).strict().parse(input))
  .handler(async ({ context, data }) =>
    (await import("./yapping-recording.server")).saveYappingPoster(context.userId, data.id, data.dataUrl));

export const scheduleYappingRecordingToMediaplan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        caption: z.string().max(300).optional(),
      })
      .strict()
      .parse(input),
  )
  .handler(async ({ context, data }) =>
    (await import("./yapping-recording.server")).autoScheduleYappingRecording(
      context.userId,
      data.id,
      data.caption,
    ),
  );
