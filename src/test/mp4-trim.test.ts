import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mp4DurationSec, sliceMp4, trimMp4 } from "@/lib/mp4-trim";
import { isShortBacking, prepareBackingFile } from "@/lib/backing-trim";
import { planBackingSegments, splitBackingFile } from "@/lib/backing-split";

const fixture = (name: string) =>
  new Blob([readFileSync(join(__dirname, "fixtures", name))], { type: "video/mp4" });

describe("trimming a backing video to 15 seconds", () => {
  it("keeps a 12-second video as one backing", async () => {
    const src = fixture("backing-12s.mp4");
    expect(await mp4DurationSec(src)).toBeCloseTo(12, 0);
    expect(await trimMp4(src, 15)).toBeNull();
  });

  it("leaves short and non-MP4 files alone", async () => {
    expect(await trimMp4(fixture("backing-4s.mp4"), 15)).toBeNull();
    expect(await trimMp4(new Blob(["not a video at all, just text"]), 15)).toBeNull();
    expect(await mp4DurationSec(new Blob(["junk"]))).toBeNull();
  });

  it("prepares a 12-second upload without trimming", async () => {
    const file = new File([fixture("backing-12s.mp4")], "clip.mp4", { type: "video/mp4" });
    const ok = await prepareBackingFile(file, async () => 12);
    expect(ok.trimmed).toBe(false);
    expect(ok.file).toBe(file);
    const failed = await prepareBackingFile(file, async () => "error");
    expect(failed.trimmed).toBe(false);
    expect(failed.file).toBe(file);
  });

  it("warns softly about videos shorter than 6 seconds", async () => {
    const short = await prepareBackingFile(
      new File([fixture("backing-4s.mp4")], "s.mp4", { type: "video/mp4" }),
      async () => 4,
    );
    expect(isShortBacking(short.durationSec)).toBe(true);
    expect(isShortBacking(8)).toBe(false);
    expect(isShortBacking(null)).toBe(false);
  });
});

describe("auto-split long backing videos into 15-second parts", () => {
  it("plans about four parts for a one-minute clip", () => {
    expect(planBackingSegments(60)).toHaveLength(4);
    expect(planBackingSegments(12)).toHaveLength(1);
    expect(planBackingSegments(16)[0]?.durationSec).toBe(15);
  });

  it("splits a 60-second MP4 into playable ~15-second files", async () => {
    const src = fixture("backing-60s.mp4");
    expect(await mp4DurationSec(src)).toBeCloseTo(60, 0);
    const first = await sliceMp4(src, 0, 15);
    expect(first).not.toBeNull();
    expect(first!.durationSec).toBeGreaterThanOrEqual(14);
    expect(first!.durationSec).toBeLessThan(17);
    const mid = await sliceMp4(src, 15, 30);
    expect(mid).not.toBeNull();
    expect(await mp4DurationSec(mid!.blob)).toBeGreaterThan(10);

    const file = new File([src], "long.mp4", { type: "video/mp4" });
    const split = await splitBackingFile(file, { probe: async () => 60 });
    expect(split.split).toBe(true);
    expect(split.files.length).toBe(4);
    expect(split.kept).toBe(4);
    for (const part of split.files) {
      const dur = await mp4DurationSec(part);
      expect(dur).toBeGreaterThan(8);
      expect(dur).toBeLessThan(18);
    }
  });

  it("respects the remaining free limit while splitting", async () => {
    const file = new File([fixture("backing-60s.mp4")], "long.mp4", { type: "video/mp4" });
    const split = await splitBackingFile(file, { maxParts: 2, probe: async () => 60 });
    expect(split.kept).toBe(2);
    expect(split.skipped).toBe(2);
    expect(split.files).toHaveLength(2);
  });
});
