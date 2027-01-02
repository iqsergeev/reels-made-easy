import { describe, expect, it } from "vitest";
import * as site from "@/lib/ig-content-sizes";
import * as worker from "../../worker/ig-content-sizes.mjs";
import { SAFE_BOTTOM, SAFE_TOP } from "../../worker/face-placement.mjs";
import { SCENARIO_SAFE_BOTTOM, SCENARIO_SAFE_TOP, scenarioStackTop } from "../../worker/scenario-layout.mjs";
import { getSlideDimensions } from "@/lib/carousel-satori.server";

describe("новые размеры контента Instagram", () => {
  it("сайт и сервер сборки используют одни константы", () => {
    for (const key of [
      "IG_REELS_SAFE_TOP",
      "IG_REELS_SAFE_BOTTOM",
      "IG_REELS_SAFE_RIGHT",
      "IG_STORIES_SAFE_TOP",
      "IG_STORIES_SAFE_BOTTOM",
      "IG_CAROUSEL_WIDTH",
      "IG_CAROUSEL_HEIGHT",
      "IG_COVER_WIDTH",
      "IG_COVER_HEIGHT",
    ] as const) {
      expect((site as Record<string, unknown>)[key]).toBe((worker as Record<string, unknown>)[key]);
    }
  });

  it("безопасная зона Reels: 250 сверху, 420 снизу", () => {
    expect(SAFE_TOP).toBe(250);
    expect(SAFE_BOTTOM).toBe(1500);
    expect(SCENARIO_SAFE_TOP).toBe(250);
    expect(SCENARIO_SAFE_BOTTOM).toBe(420);
    expect(scenarioStackTop(2000)).toBe(250);
    expect(scenarioStackTop(1200) + 1200).toBeLessThanOrEqual(1500);
  });

  it("карусель по умолчанию 3:4, старые форматы сохранены", () => {
    expect(getSlideDimensions()).toEqual({ width: 1080, height: 1440 });
    expect(getSlideDimensions("3:4")).toEqual({ width: 1080, height: 1440 });
    expect(getSlideDimensions("4:5")).toEqual({ width: 1080, height: 1350 });
    expect(getSlideDimensions("1:1")).toEqual({ width: 1080, height: 1080 });
  });
});
