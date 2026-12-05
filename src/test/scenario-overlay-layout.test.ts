import { describe, expect, it } from "vitest";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  SCENARIO_BLOCK_GAP,
  SCENARIO_COL_LEFT_RATIO,
  SCENARIO_COL_RIGHT_RATIO,
  SCENARIO_LINE_HEIGHT_RATIO,
  SCENARIO_OVERLAY_ALIGN,
  SCENARIO_STACK_Y_SHIFT_RATIO,
  layoutScenarioPreview,
} from "@/lib/scenario-overlay-layout";

const P = [
  "Брат за столом спросил, сколько я зарабатываю, а жена ответила за меня. Назвала вдвое меньше. Я сказал при всей родне: «Ну спасибо. Опозорила».",
  "Она молча положила руку мне на колено.",
  "А через полчаса брат встал с бокалом, и я понял, зачем она это сделала…",
];

describe("scenario overlay layout", () => {
  it("defaults to variant A and the tighter spacing", () => {
    expect(SCENARIO_OVERLAY_ALIGN).toBe("right");
    expect(SCENARIO_BLOCK_GAP).toBe(14);
    expect(SCENARIO_LINE_HEIGHT_RATIO).toBe(1.15);
    expect(SCENARIO_STACK_Y_SHIFT_RATIO).toBe(0.05);
  });

  it("keeps plates inside the left column and below the vertical center", () => {
    const preview = layoutScenarioPreview(P);
    expect(preview).not.toBeNull();
    const left = FRAME_WIDTH * SCENARIO_COL_LEFT_RATIO;
    const right = FRAME_WIDTH * SCENARIO_COL_RIGHT_RATIO;
    for (const block of preview!.blocks) {
      expect(block.x).toBeGreaterThanOrEqual(left - 1);
      expect(block.x + block.w).toBeLessThanOrEqual(right + 1);
    }
    const mid = (preview!.blocks[0]!.center + preview!.blocks.at(-1)!.center) / 2;
    expect(mid).toBeGreaterThan(FRAME_HEIGHT / 2);
  });
});
