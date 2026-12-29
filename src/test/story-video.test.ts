import { describe, expect, it } from "vitest";
import {
  ensureStoryCta,
  isStoryVideoRequest,
  missingStoryBrief,
  normalizeStoryBrief,
  storyEstimate,
  storyHasCta,
  storySceneCount,
  type StoryScene,
} from "@/lib/story-video";
import { readPodlozhkaState } from "@/lib/chat-help-turns";
import { isFreeLicense, searchStockTitles } from "@/lib/story-stock.server";

const scene = (voice: string, plate = ""): StoryScene => ({
  id: "s1",
  voice,
  plate,
  query: "",
  assetId: "a",
  crop: "center",
  duration: 5,
});

describe("story video", () => {
  it("routes story requests", () => {
    expect(
      isStoryVideoRequest(
        "Сделай готовый ролик 35-40 с для цветочной мастерской без своих исходников, со стоками, диктором, субтитрами и музыкой",
      ),
    ).toBe(true);
    expect(isStoryVideoRequest("Сюжетный ролик про кофейню")).toBe(true);
    expect(
      isStoryVideoRequest("Нужен ролик со стоками и озвучкой, без AI-генерации, не раскадровка"),
    ).toBe(true);
    expect(isStoryVideoRequest("Подбери хуки для моего видео")).toBe(false);
    expect(isStoryVideoRequest("Напиши сценарий для ролика с озвучкой, субтитрами и музыкой")).toBe(
      false,
    );
  });
  it("asks only for missing brief fields", () => {
    expect(
      missingStoryBrief(normalizeStoryBrief({ niche: "цветы", topic: "букет", duration: 38 })),
    ).toEqual(["cta"]);
    expect(normalizeStoryBrief({ duration: 38 }).duration).toBe(40);
  });
  it("keeps 6-12 scenes and prices stages", () => {
    expect([30, 40, 60, 90].map((d) => storySceneCount(d as 30))).toEqual([6, 8, 10, 12]);
    expect(storyEstimate(40).total).toBe(21);
    expect(storyEstimate(40, { reuseVoice: true }).total).toBe(12);
  });
  it("requires the call to action in the last scene", () => {
    const weak = [scene("Выбери букет по настроению.", "БУКЕТ")];
    expect(storyHasCta(weak, "БУКЕТ")).toBe(false);
    expect(storyHasCta(ensureStoryCta(weak, "БУКЕТ"), "БУКЕТ")).toBe(true);
    expect(
      storyHasCta(ensureStoryCta(weak, "Напиши «БУКЕТ» в директ"), "Напиши «БУКЕТ» в директ"),
    ).toBe(true);
    expect(storyHasCta([scene("Напиши «БУКЕТ» и мы поможем")], "БУКЕТ")).toBe(true);
  });
  it("persists the chat state", () => {
    expect(readPodlozhkaState(JSON.stringify({ kind: "story", request: "x" }))?.kind).toBe("story");
  });
  it("uses only free stock", async () => {
    expect(isFreeLicense("cc0", "false", "")).toBe(true);
    expect(isFreeLicense("cc-by-4.0", "true", "")).toBe(false);
    expect((await searchStockTitles("bouquet", 3)).length).toBe(3);
  });
});
