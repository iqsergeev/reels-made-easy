import { describe, expect, it } from "vitest";
import {
  FALLBACK_HOOK_SEC,
  MIN_HOOK_SEC,
  cutFrame,
  cutSecondsFromFrame,
  maxHookWindow,
  parseProbe,
  parseSceneTimestamps,
  pickCutPoint,
  probeArgs,
  sceneDetectArgs,
  sceneSelect,
} from "./cut-detect.mjs";

describe("cut detection", () => {
  it("parses pts_time stamps from a showinfo log", () => {
    const log = "n:0 pts:94 pts_time:3.133333\nn:1 pts:133 pts_time:4.433333\nignored";
    expect(parseSceneTimestamps(log)).toEqual([3.133333, 4.433333]);
    expect(parseSceneTimestamps("")).toEqual([]);
  });

  it("picks the first scene inside the hook window", () => {
    // Как в тестовом ролике DfrPzfFOpDZ: первая сцена на 3.13 с.
    expect(pickCutPoint([3.133333, 7.066667, 9.6], 38.733)).toBe(3.133333);
    // Как в DeSTv5SRGup: стык на 4.43 с.
    expect(pickCutPoint([4.433333, 6.766667, 9.766667], 41.333)).toBe(4.433333);
  });

  it("ignores a cut that is too early or too late and falls back", () => {
    expect(pickCutPoint([0.2], 40)).toBe(FALLBACK_HOOK_SEC);
    // 12 с при длительности 20 — за окном (8 с и 45%).
    expect(pickCutPoint([12], 20)).toBe(FALLBACK_HOOK_SEC);
    // Для ролика 10 с запасной срез — 20% длительности (2 с), не полные 3 с.
    expect(pickCutPoint([], 10)).toBe(2);
    expect(pickCutPoint([], 4)).toBeLessThanOrEqual(maxHookWindow(4));
    expect(pickCutPoint([0.5], 2)).toBeGreaterThanOrEqual(0);
  });

  it("does not pick a scene before the minimum hook length", () => {
    const cut = pickCutPoint([0.3, 1.2, 5], 30);
    expect(cut).toBe(1.2);
    expect(cut).toBeGreaterThanOrEqual(MIN_HOOK_SEC);
  });

  it("converts seconds to a frame index and back", () => {
    expect(cutFrame(3.133333, 30)).toBe(94);
    expect(cutFrame(4.433333, 30)).toBe(133);
    expect(cutSecondsFromFrame(94, 30)).toBeCloseTo(3.133333, 5);
  });

  it("parses ffprobe json and builds ffmpeg args", () => {
    const probe = parseProbe({
      format: { duration: "38.756" },
      streams: [
        { codec_type: "video", width: 1080, height: 1920, avg_frame_rate: "30/1", duration: "38.733333", nb_frames: "1162" },
        { codec_type: "audio", codec_name: "aac" },
      ],
    });
    expect(probe).toMatchObject({ duration: 38.733333, fps: 30, width: 1080, height: 1920, hasAudio: true, nbFrames: 1162 });
    expect(sceneSelect(0.25)).toContain("gt(scene,0.25)");
    expect(sceneDetectArgs("/tmp/in.mp4").join(" ")).toContain("showinfo");
    expect(probeArgs("/tmp/in.mp4")).toContain("json");
  });
});
