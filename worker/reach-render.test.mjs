import { describe, expect, it } from "vitest";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildExtractAudioArgs,
  buildExtractTailArgs,
  buildReachFilterComplex,
  buildReachRenderArgs,
  drawtextLayer,
  ffmpegColor,
  hookVideoChain,
  needsBackingLoop,
  pickBackingAsset,
  reachObjectPaths,
} from "./reach-render.mjs";

const font = "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf";

describe("backing pick and colors", () => {
  it("prefers a talking_head подложка when the hook is a person", () => {
    const assets = [
      { file_name: "scenic.mp4", backing_kind: "other" },
      { file_name: "face.mp4", backing_kind: "talking_head" },
    ];
    expect(pickBackingAsset(assets, "person")?.file_name).toBe("face.mp4");
    expect(pickBackingAsset(assets, "other")?.file_name).toBe("scenic.mp4");
    expect(pickBackingAsset(assets, "person")).toEqual(assets[1]);
    expect(pickBackingAsset([], "person")).toBeNull();
  });

  it("falls back to the first asset when no talking_head tag is set", () => {
    expect(pickBackingAsset([{ file_name: "only.mp4" }], "person")?.file_name).toBe("only.mp4");
  });

  it("formats ffmpeg 5.1 colors", () => {
    expect(ffmpegColor("#FFFFFF")).toBe("0xFFFFFF");
    expect(ffmpegColor("black", 0.45)).toBe("black@0.45");
    expect(ffmpegColor("white")).toBe("white");
  });
});

describe("ffmpeg command builders", () => {
  it("draws a timed Cyrillic layer with enable=between and a text file", () => {
    const filter = drawtextLayer(
      { content: "на каком языке", x: 0.5, y: 0.2, font_size: 48, font_color: "white", stroke_width: 4, start_sec: 0, end_sec: 3.133 },
      { fontFile: font, textFile: "/tmp/layer.txt", defaultEnd: 3.133 },
    );
    expect(filter).toContain("drawtext=fontfile=");
    expect(filter).toContain("textfile=/tmp/layer.txt");
    expect(filter).toContain("fontsize=48");
    expect(filter).toContain("enable='between(t,0,3.133)'");
    expect(filter).toContain("borderw=4");
    expect(filter).not.toContain("text_align");
  });

  it("trims the hook before drawing text and concats the tail", () => {
    const complex = buildReachFilterComplex({
      cutFrame: 94,
      layers: [{ content: "Хук", x: 0.5, y: 0.2, start_sec: 0, end_sec: 3.133, region: "hook" }],
      fontFiles: { bold: font, regular: font },
      lineFiles: ["/tmp/hook-line-1.txt"],
      hookDuration: 3.133,
    });
    expect(complex).toContain("scale=1080:1920:force_original_aspect_ratio=increase");
    expect(complex).toContain("crop=1080:1920");
    const hookPart = complex.slice(0, complex.indexOf("[hook]"));
    expect(hookPart.indexOf("trim=end_frame=94")).toBeLessThan(hookPart.indexOf("drawtext="));
    expect(complex).toContain("concat=n=2:v=1:a=0");
    expect(complex).toContain("[0:v]");
    expect(complex).toContain("[1:v]");
  });

  it("loops a short подложка and copies original audio", () => {
    expect(needsBackingLoop(2, 3.133)).toBe(true);
    expect(needsBackingLoop(12, 3.133)).toBe(false);
    const args = buildReachRenderArgs({
      backing: "/tmp/pod.mp4",
      tail: "/tmp/tail.mp4",
      audio: "/tmp/audio.m4a",
      output: "/tmp/out.mp4",
      cutFrame: 94,
      backingDuration: 2,
      layers: [],
      fontFiles: { regular: font },
      lineFiles: [],
    });
    expect(args.slice(args.indexOf("-stream_loop"), args.indexOf("-stream_loop") + 2)).toEqual(["-stream_loop", "-1"]);
    expect(args).toContain("-c:a");
    expect(args[args.indexOf("-c:a") + 1]).toBe("copy");
    expect(args).toContain("-map");
    expect(args).toContain("2:a");
    expect(args).not.toContain("text_align");
  });

  it("builds extract commands for the tail and the untouched audio", () => {
    const tail = buildExtractTailArgs({ input: "/tmp/src.mp4", output: "/tmp/tail.mp4", cutFrame: 94 });
    expect(tail).toContain("-ss");
    expect(tail[tail.indexOf("-ss") + 1]).toBeCloseTo ? tail[tail.indexOf("-ss") + 1] : "3.1333333333333333";
    expect(Number(tail[tail.indexOf("-ss") + 1])).toBeCloseTo(94 / 30, 5);
    expect(tail).toContain("-an");
    const audio = buildExtractAudioArgs({ input: "/tmp/src.mp4", output: "/tmp/audio.m4a" });
    expect(audio).toEqual(["-y", "-hide_banner", "-i", "/tmp/src.mp4", "-vn", "-c:a", "copy", "/tmp/audio.m4a"]);
  });

  it("places library and user-upload objects under stable prefixes", () => {
    expect(reachObjectPaths("tid", null).tail).toBe("library/tid/tail.mp4");
    expect(reachObjectPaths("tid", "uid").audio).toBe("uid/tid/audio.m4a");
  });
});
