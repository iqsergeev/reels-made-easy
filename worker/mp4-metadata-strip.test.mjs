import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cleanMp4FileInPlace, stripMp4Metadata } from "./mp4-metadata-strip.mjs";
import { stripMp4Metadata as siteStrip } from "../src/lib/video-metadata-strip.ts";

const ffmpeg = spawnSync("ffmpeg", ["-version"]);
const haveFfmpeg = ffmpeg.status === 0;

describe("XR-META-019: очистка метаданных в рендер-воркере", () => {
  it.skipIf(!haveFfmpeg)("убирает compressorname, moov/udta и имя обработчика, поток не меняется", async () => {
    const dir = mkdtempSync(join(tmpdir(), "xr-meta-019-"));
    try {
      const file = join(dir, "reel-1.mp4");
      const run = spawnSync("ffmpeg", [
        "-y", "-v", "error",
        "-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=1",
        "-f", "lavfi", "-i", "sine=d=1",
        "-c:v", "libx264", "-c:a", "aac", "-map_metadata", "-1", "-fflags", "+bitexact",
        "-metadata:s:v", "handler_name=ISO Media file produced by Google Inc.",
        file,
      ]);
      expect(run.status).toBe(0);
      const before = new Uint8Array(readFileSync(file));
      const probe = (f) => String(spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream_tags=handler_name:stream_tags=encoder", "-of", "default=nw=1", f]).stdout);
      expect(probe(file)).toContain("Lavc");
      expect(probe(file)).toContain("Google Inc.");
      const md5 = (f) => String(spawnSync("ffmpeg", ["-v", "error", "-i", f, "-map", "0", "-c", "copy", "-f", "md5", "-"]).stdout);
      const md5Before = md5(file);
      expect(await cleanMp4FileInPlace(file, "test")).toBe(true);
      const after = probe(file);
      expect(after).not.toContain("Lavc");
      expect(after).not.toContain("Google");
      expect(after).toContain("VideoHandler");
      expect(md5(file)).toBe(md5Before);
      const cleaned = new Uint8Array(readFileSync(file));
      expect(Buffer.from(stripMp4Metadata(before).buf).equals(Buffer.from(siteStrip(before).buf))).toBe(true);
      expect(await cleanMp4FileInPlace(file, "test")).toBe(false);
      expect(Buffer.from(new Uint8Array(readFileSync(file))).equals(Buffer.from(cleaned))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("не трогает не-видео файлы", async () => {
    expect(await cleanMp4FileInPlace("/nonexistent/preview.png", "test")).toBe(false);
  });
});
