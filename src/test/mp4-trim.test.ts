import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mp4DurationSec, trimMp4 } from "@/lib/mp4-trim";
import { isShortBacking, prepareBackingFile } from "@/lib/backing-trim";

const fixture = (name: string) =>
  new Blob([readFileSync(join(__dirname, "fixtures", name))], { type: "video/mp4" });

describe("trimming a backing video to 10 seconds", () => {
  it("keeps the first 10 seconds of a 12-second video and reads back as ~10s", async () => {
    const src = fixture("backing-12s.mp4");
    expect(await mp4DurationSec(src)).toBeCloseTo(12, 0);
    const res = await trimMp4(src, 10);
    expect(res).not.toBeNull();
    expect(res!.originalSec).toBeCloseTo(12, 0);
    expect(res!.durationSec).toBeGreaterThanOrEqual(10);
    expect(res!.durationSec).toBeLessThan(11);
    expect(res!.blob.size).toBeLessThan(src.size);
    const again = await mp4DurationSec(res!.blob);
    expect(again).toBeCloseTo(res!.durationSec, 2);
    // Повторно резать нечего.
    expect(await trimMp4(res!.blob, 10)).toBeNull();
  });

  it("leaves short and non-MP4 files alone", async () => {
    expect(await trimMp4(fixture("backing-4s.mp4"), 10)).toBeNull();
    expect(await trimMp4(new Blob(["not a video at all, just text"]), 10)).toBeNull();
    expect(await mp4DurationSec(new Blob(["junk"]))).toBeNull();
  });

  it("prepares the upload: trimmed file when the check passes, original when the browser fails it", async () => {
    const file = new File([fixture("backing-12s.mp4")], "clip.mp4", { type: "video/mp4" });
    const ok = await prepareBackingFile(file, async () => 10);
    expect(ok.trimmed).toBe(true);
    expect(ok.file.size).toBeLessThan(file.size);
    expect(ok.file.name).toBe("clip.mp4");
    const failed = await prepareBackingFile(file, async () => "error");
    expect(failed.trimmed).toBe(false);
    expect(failed.file).toBe(file);
    expect(failed.durationSec).toBeCloseTo(12, 0);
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
