import { z } from "zod";
import { HOOK_TEXT_MAX, hookForVideo } from "./hook-text";
import { SCENARIO_CAPTION_MAX } from "./scenario-reels";
import { cleanHookText } from "./workshop-drafts";

/** Same projection as the simple preview and queue. Captions are not rewritten. */
export const workshopHeadlineText = (raw: string) => hookForVideo(cleanHookText(raw));
export const reviewedWorkshopHeadline = z.object({
  hookText: z.string().min(1).max(HOOK_TEXT_MAX).refine((value) => workshopHeadlineText(value) === value),
  caption: z.string().min(1).max(SCENARIO_CAPTION_MAX).refine((value) => value === value.trim()),
}).strict();
export type ReviewedWorkshopHeadline = z.infer<typeof reviewedWorkshopHeadline>;
