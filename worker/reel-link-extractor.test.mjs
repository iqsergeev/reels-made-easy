import { describe, expect, it } from "vitest";
import { mkdtemp, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  cleanupTempDir,
  computeKeyframeTimestamps,
  parseInstagramReelUrl,
} from "./reel-link-extractor.mjs";

describe("reel-link-extractor", () => {
  it("parses valid Instagram reel, reels and post URLs", () => {
    expect(parseInstagramReelUrl("https://www.instagram.com/reel/DKx9AbC123/")).toEqual({
      ok: true,
      code: "DKx9AbC123",
      kind: "reel",
      canonicalUrl: "https://www.instagram.com/reel/DKx9AbC123/",
    });
    expect(parseInstagramReelUrl("instagram.com/reels/XYZ_987-a/?igsh=123")).toEqual({
      ok: true,
      code: "XYZ_987-a",
      kind: "reel",
      canonicalUrl: "https://www.instagram.com/reel/XYZ_987-a/",
    });
    expect(parseInstagramReelUrl("https://m.instagram.com/p/PostCode12/")).toEqual({
      ok: true,
      code: "PostCode12",
      kind: "post",
      canonicalUrl: "https://www.instagram.com/p/PostCode12/",
    });
  });

  it("rejects empty and non-Instagram URLs", () => {
    expect(parseInstagramReelUrl("")).toEqual({ ok: false, error: "empty" });
    expect(parseInstagramReelUrl("https://tiktok.com/@user/video/123")).toEqual({
      ok: false,
      error: "invalid_url",
    });
  });

  it("computes 8-12 sorted keyframe timestamps incorporating scene cuts", () => {
    const ts = computeKeyframeTimestamps(20, [3.0, 8.5, 14.0], 10);
    expect(ts.length).toBeGreaterThanOrEqual(8);
    expect(ts.length).toBeLessThanOrEqual(12);
    expect(ts).toContain(3.25);
    expect(ts).toContain(8.75);
    const sorted = [...ts].sort((a, b) => a - b);
    expect(ts).toEqual(sorted);
  });

  it("removes temporary folder and mp4 on cleanupTempDir", async () => {
    const dir = await mkdtemp(join(tmpdir(), "xreels-test-clean-"));
    const mp4 = join(dir, "source.mp4");
    await writeFile(mp4, Buffer.from("demo"));
    await cleanupTempDir(dir);
    await expect(stat(dir)).rejects.toThrow();
  });
});
