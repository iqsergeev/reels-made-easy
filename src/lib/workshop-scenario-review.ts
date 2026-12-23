import { z } from "zod";
import { SCENARIO_TEXT_MAX } from "./scenario-samples";
import { SCENARIO_CAPTION_MAX } from "./scenario-reels";

export const reviewedWorkshopScenario = z.object({
  hookText: z.string().max(SCENARIO_TEXT_MAX).refine((text) => {
    const blocks = text.split("\n\n");
    return blocks.length >= 1 && blocks.length <= 3 && blocks.every((block) => block.trim() && !/[\r\n]/.test(block));
  }),
  caption: z.string().max(SCENARIO_CAPTION_MAX).refine((text) => !!text.trim()),
}).strict();

export type ReviewedWorkshopScenario = z.infer<typeof reviewedWorkshopScenario>;
