import { describe, expect, it } from "vitest";
import {
  SAMPLE_HEIGHT,
  SAMPLE_WIDTH,
  analysisArgs,
  analyzeRegions,
  regionPixels,
  sampleTimes,
  stylesFromAnalysis,
} from "./analysis.mjs";

describe("background analysis", () => {
  it("samples several moments across a clip and one frame for stills", () => {
    expect(sampleTimes(10)).toEqual([1, 3, 5, 7, 9]);
    expect(sampleTimes(null)).toEqual([0]);
    expect(sampleTimes(0.2)).toEqual([0]);
    expect(sampleTimes(Number.NaN)).toEqual([0]);
  });

  it("builds a single ffmpeg call with fast input seeking and raw gray output", () => {
    const args = analysisArgs("/tmp/in.mp4", [1, 3]);
    expect(args.filter((a) => a === "-ss")).toHaveLength(2);
    expect(args.indexOf("-ss")).toBeLessThan(args.indexOf("-i"));
    const graph = args[args.indexOf("-filter_complex") + 1];
    expect(graph).toContain("crop=1080:1920");
    expect(graph).toContain(`scale=${SAMPLE_WIDTH}:${SAMPLE_HEIGHT}:flags=area`);
    expect(graph).toContain("vstack=inputs=2");
    expect(args).toContain("rawvideo");
    expect(args).toContain("gray");
    expect(analysisArgs("/tmp/in.jpg", [0]).join(" ")).toContain("[s0]null[out]");
  });

  it("reads region pixels from stacked downscaled frames", () => {
    const frame = SAMPLE_WIDTH * SAMPLE_HEIGHT;
    const raw = new Uint8Array(frame * 2);
    raw.fill(10, 0, frame);
    raw.fill(200, frame);
    const pixels = regionPixels(raw, 2, { x: 0, y: 0, w: 100, h: 100 });
    expect(pixels).toHaveLength(2 * 10 * 10);
    expect(pixels.filter((v) => v === 10)).toHaveLength(100);
    expect(pixels.filter((v) => v === 200)).toHaveLength(100);
  });

  it("fails soft when ffmpeg is missing or the input is broken", async () => {
    const regions = { hook: { x: 108, y: 856, w: 864, h: 208 } };
    expect(await analyzeRegions("/nonexistent.mp4", regions, { ffmpeg: "/nonexistent/ffmpeg", ffprobe: "/nonexistent/ffprobe" })).toBeNull();
    expect(stylesFromAnalysis(null)).toEqual({});
  });
});

describe("photo analysis", () => {
  it("reads a still image without -ss (ffmpeg 5.1 returns no frame for image2 with -ss)", async () => {
    const { analysisArgs } = await import("./analysis.mjs");
    const args = analysisArgs("in.jpg", [0], { image: true });
    expect(args).not.toContain("-ss");
    expect(args.filter((a) => a === "-i")).toHaveLength(1);
  });
});
