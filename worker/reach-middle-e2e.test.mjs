import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeReachSource, renderReachReel } from "./reach-pipeline.mjs";
import { parseProbe } from "./cut-detect.mjs";

function hasFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-hide_banner", "-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const font = ["/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf", "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"].find(existsSync);

function probe(file) {
  return parseProbe(execFileSync("ffprobe", [
    "-v", "error", "-show_entries", "format=duration", "-show_entries",
    "stream=codec_type,width,height,avg_frame_rate,nb_frames,duration", "-of", "json", file,
  ], { encoding: "utf8" }));
}

/** Средний цвет кадра в момент t (1×1 rgb24). */
function colorAt(file, t) {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  return [...raw.subarray(0, 3)];
}

// Синтетический «трендовый» ролик: чёрный 2 с, белый 2 с, синий 3 с, музыка (синус) 7 с.
describe.skipIf(!hasFfmpeg() || !font)("middle insert with real ffmpeg (synthetic clips)", () => {
  it("replaces the middle shot with the подложка, keeps head, tail and continuous audio", async () => {
    const dir = await mkdtemp(join(tmpdir(), "reach-middle-"));
    try {
      const source = join(dir, "source.mp4");
      const backing = join(dir, "backing.mp4");
      execFileSync("ffmpeg", [
        "-v", "error", "-y",
        "-f", "lavfi", "-i", "color=c=black:s=540x960:r=30:d=2",
        "-f", "lavfi", "-i", "color=c=white:s=540x960:r=30:d=2",
        "-f", "lavfi", "-i", "color=c=blue:s=540x960:r=30:d=3",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=7",
        "-filter_complex", "[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]",
        "-map", "[v]", "-map", "3:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", source,
      ]);
      execFileSync("ffmpeg", [
        "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=yellow:s=540x960:r=30:d=1",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", backing,
      ]);
      const layers = [{ content: "Хук над серединой", x: 0.5, y: 0.2, start_sec: 2, end_sec: 4 }];
      const analysis = await analyzeReachSource(source, {
        workdir: join(dir, "analysis"),
        manualLayers: layers,
        manualHookType: "other",
        env: {},
      });
      expect(analysis.insert_position).toBe("middle");
      expect(analysis.insert_start_sec).toBeCloseTo(2, 1);
      expect(analysis.insert_end_sec).toBeCloseTo(4, 1);
      expect(analysis.cut_point_sec).toBeCloseTo(4, 1);
      expect(existsSync(analysis.head_path)).toBe(true);

      const output = join(dir, "out.mp4");
      await renderReachReel({
        backing,
        head: analysis.head_path,
        insertPosition: analysis.insert_position,
        insertStartSec: analysis.insert_start_sec,
        insertEndSec: analysis.insert_end_sec,
        tail: analysis.tail_path,
        audio: analysis.audio_path,
        output,
        cutFrame: analysis.cut_frame,
        cutPointSec: analysis.cut_point_sec,
        backingDuration: 1,
        layers: analysis.text_layers,
        fontBold: font,
        fontRegular: font,
        workdir: join(dir, "render"),
      });
      const out = probe(output);
      expect(out.width).toBe(1080);
      expect(out.height).toBe(1920);
      expect(out.hasAudio).toBe(true);
      expect(Math.abs(out.duration - 7)).toBeLessThan(0.3);
      const [r1, g1, b1] = colorAt(output, 1);
      expect(Math.max(r1, g1, b1)).toBeLessThan(60); // head: чёрный
      const [r2, g2, b2] = colorAt(output, 3.5);
      expect(r2).toBeGreaterThan(150); expect(g2).toBeGreaterThan(150); expect(b2).toBeLessThan(100); // подложка: жёлтый
      const [r3, g3, b3] = colorAt(output, 5.5);
      expect(b3).toBeGreaterThan(150); expect(r3).toBeLessThan(80); expect(g3).toBeLessThan(80); // хвост: синий
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 120_000);
});
