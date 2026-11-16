import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { analyzeReachSource, renderReachReel } from "./reach-pipeline.mjs";
import { parseProbe } from "./cut-detect.mjs";

const srcDir = "/workspace/meme-test/src";
const backing = "/workspace/e2e/podlozhka-test.mp4";
const outDir = "/workspace/meme-test";
const localSources = existsSync(join(srcDir, "DfrPzfFOpDZ.mp4"))
  && existsSync(join(srcDir, "DeSTv5SRGup.mp4"))
  && existsSync(backing);

// Локальные Instagram-файлы только для проверки конвейера на этой машине.
// В продуктовую базу и в бакет шаблонов они не попадают.
const cases = [
  {
    id: "DfrPzfFOpDZ",
    output: join(outDir, "reach-test-1.mp4"),
    hookType: "person",
    expectedCut: 3.133,
    layers: [
      {
        content: "на каком языке говорит этот мужчина?\nникогда такого не слышал.",
        x: 0.5,
        y: 0.42,
        font_size: 52,
        font_color: "white",
        stroke_color: "black",
        stroke_width: 4,
        start_sec: 0,
        end_sec: 3.133,
        region: "hook",
      },
    ],
  },
  {
    id: "DeSTv5SRGup",
    output: join(outDir, "reach-test-2.mp4"),
    hookType: "person",
    expectedCut: 4.433,
    layers: [
      {
        content: "Сейчас в песнях, мужчины оскорбляют женщин…\n«Челентано пел!»",
        x: 0.5,
        y: 0.48,
        font_size: 48,
        font_color: "white",
        stroke_color: "black",
        stroke_width: 4,
        start_sec: 0,
        end_sec: 4.433,
        region: "hook",
      },
    ],
  },
];

describe.skipIf(!localSources)("reach pipeline e2e (local fixtures only)", () => {
  it("analyzes two local sources, splices the test подложка and keeps original audio", async () => {
    await mkdir(outDir, { recursive: true });
    const backingProbe = parseProbe(execFileSync("ffprobe", [
      "-v", "error", "-show_entries", "format=duration", "-show_entries",
      "stream=codec_type,width,height,avg_frame_rate,nb_frames,duration", "-of", "json", backing,
    ], { encoding: "utf8" }));

    for (const item of cases) {
      const source = join(srcDir, `${item.id}.mp4`);
      const workdir = join(outDir, `reach-work-${item.id}`);
      await rm(workdir, { recursive: true, force: true });
      await mkdir(workdir, { recursive: true });
      const analysis = await analyzeReachSource(source, {
        workdir,
        manualLayers: item.layers,
        manualHookType: item.hookType,
        env: {},
      });
      expect(analysis.status).toBe("ready");
      expect(analysis.cut_frame).toBeGreaterThan(20);
      expect(analysis.cut_point_sec).toBeCloseTo(item.expectedCut, 0); // в пределах 0.5 с
      expect(Math.abs(analysis.cut_point_sec - item.expectedCut)).toBeLessThan(0.6);
      expect(existsSync(analysis.tail_path)).toBe(true);
      expect(existsSync(analysis.audio_path)).toBe(true);

      const sourceProbe = parseProbe(execFileSync("ffprobe", [
        "-v", "error", "-show_entries", "format=duration", "-show_entries",
        "stream=codec_type,width,height,avg_frame_rate,nb_frames,duration", "-of", "json", source,
      ], { encoding: "utf8" }));

      await renderReachReel({
        backing,
        tail: analysis.tail_path,
        audio: analysis.audio_path,
        output: item.output,
        cutFrame: analysis.cut_frame,
        cutPointSec: analysis.cut_point_sec,
        backingDuration: backingProbe.duration,
        layers: item.layers,
        workdir: join(workdir, "render"),
      });
      const info = await stat(item.output);
      expect(info.size).toBeGreaterThan(100_000);
      expect(info.size).toBeLessThan(20 * 1024 * 1024);
      const outProbe = parseProbe(execFileSync("ffprobe", [
        "-v", "error", "-show_entries", "format=duration", "-show_entries",
        "stream=codec_type,width,height,avg_frame_rate,nb_frames,duration", "-of", "json", item.output,
      ], { encoding: "utf8" }));
      expect(outProbe.width).toBe(1080);
      expect(outProbe.height).toBe(1920);
      expect(outProbe.hasAudio).toBe(true);
      expect(Math.abs(outProbe.duration - sourceProbe.duration)).toBeLessThan(0.4);
    }
  }, 180_000);
});
