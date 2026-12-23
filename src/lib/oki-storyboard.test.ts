import { describe, expect, it } from "vitest";
import {
  STORYBOARD_DEFAULT_VIDEO_MODEL_ID,
  STORYBOARD_SPLIT_COST,
  buildStoryboardFramePrompt,
  buildStoryboardVideoPayload,
  detectOkiStoryboardScript,
  estimateStoryboardFramesCost,
  estimateStoryboardTotalCreateCost,
  estimateStoryboardVideoCost,
  getStoryboardVideoModels,
  normalizeStoryboardBreakdown,
  storyboardFrameUnitCost,
} from "./oki-storyboard";

describe("oki-storyboard", () => {
  it("detects explicit storyboard requests and video script replies, but skips carousel-only", () => {
    expect(
      detectOkiStoryboardScript(
        "Сделай раскадровку рекламного ролика кофейни",
        "Вот сценарий ролика: утро, бариста варит эспрессо, солнечный свет падает на чашку и клиент улыбается.",
      ),
    ).toBeTruthy();

    expect(
      detectOkiStoryboardScript(
        "Напиши сценарий фильма про путешественника",
        "Сцена 1. Вокзал на рассвете. Главный герой стоит с рюкзаком, в руках старый билет. Поезд медленно подходит к перрону, пар поднимается вверх, вокруг просыпается город.",
      ),
    ).toBeTruthy();

    expect(
      detectOkiStoryboardScript(
        "Сделай карусель про 5 ошибок в Reels",
        "Слайд 1: Ошибка 1. Слайд 2: Ошибка 2. Слайд 3: Ошибка 3. Слайд 4: Ошибка 4. Слайд 5: Итог и призыв подписаться.",
      ),
    ).toBeNull();
  });

  it("normalizes AI breakdown strictly to target frame count and sanitizes long dashes", () => {
    const out = normalizeStoryboardBreakdown(
      {
        title: "Утренний кофе — история",
        characterDesc: "Young barista in black apron",
        scenes: [
          { sceneText: "Сцена 1 — рассвет", prompt: "Wide shot of coffee shop at sunrise" },
          { sceneText: "Сцена 2 — эспрессо", prompt: "Close-up of espresso pouring" },
        ],
      },
      12,
      "Fallback script",
    );
    expect(out.title).toBe("Утренний кофе - история");
    expect(out.scenes).toHaveLength(12);
    expect(out.scenes[0]!.idx).toBe(1);
    expect(out.scenes[11]!.idx).toBe(12);
    expect(out.scenes[0]!.sceneText).not.toContain("—");
  });

  it("computes frame, total, and video credit pricing from existing model costs", () => {
    expect(storyboardFrameUnitCost()).toBe(5);
    expect(STORYBOARD_SPLIT_COST).toBe(1);
    expect(estimateStoryboardFramesCost(12)).toBe(60);
    expect(estimateStoryboardTotalCreateCost(12)).toBe(61);
    expect(estimateStoryboardTotalCreateCost(16)).toBe(81);
    expect(estimateStoryboardVideoCost("happywan", 2, "720p")).toBe(32);
    expect(estimateStoryboardVideoCost("happywan", 30, "720p")).toBe(480);
  });

  it("puts Happy One first in video models and enforces per-model ref and duration limits", () => {
    const models = getStoryboardVideoModels();
    expect(models[0]?.id).toBe(STORYBOARD_DEFAULT_VIDEO_MODEL_ID);

    const makeFrames = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        idx: i + 1,
        sceneText: `Сцена ${i + 1}`,
        prompt: `Prompt ${i + 1}`,
        imageUrl: `https://example.com/frame-${i + 1}.jpg`,
      }));

    // HappyWan accepts up to 50 frames and clamps duration to 2-45s
    const okPayload = buildStoryboardVideoPayload({
      modelId: "happywan",
      duration: 2,
      quality: "720p",
      aspect: "9:16",
      styleId: "cinematic",
      characterDesc: "Barista in black apron",
      frames: makeFrames(12),
    });
    expect(okPayload.ok).toBe(true);
    if (okPayload.ok) {
      expect(okPayload.duration).toBe(2);
      expect(okPayload.imageUrls).toHaveLength(12);
      expect(okPayload.cost).toBe(32);
      expect(okPayload.prompt).toContain("Frame 1");
      expect(okPayload.prompt).toContain("Frame 12");
    }

    // Seedance 2.0 Fast rejects 12 frames (limit 9)
    const tooMany = buildStoryboardVideoPayload({
      modelId: "seedance-2-fast",
      duration: 6,
      quality: "720p",
      aspect: "9:16",
      styleId: "cinematic",
      characterDesc: "",
      frames: makeFrames(12),
    });
    expect(tooMany).toEqual({ ok: false, error: "too_many_frames", maxFrames: 9 });
  });

  it("builds frame prompt with character consistency and style cues", () => {
    const p = buildStoryboardFramePrompt({
      scenePrompt: "Hero enters the room",
      characterDesc: "Woman in red coat",
      styleId: "noir",
      hasCharacterRef: true,
    });
    expect(p).toContain("reference image");
    expect(p).toContain("Woman in red coat");
    expect(p).toContain("neo-noir");
  });
});
