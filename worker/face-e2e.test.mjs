import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { detectFaces } from "./face-detect.mjs";
import { chooseHookPlacement, padFace, textRect } from "./face-placement.mjs";
import { FRAME_HEIGHT, buildRenderArgs, buildVideoFilter, hookLines } from "./overlay.mjs";

// Сквозная проверка: сгенерированный портрет (worker/fixtures/face-center.jpg, лицо по центру кадра)
// → YuNet → раскладка → настоящий рендер ffmpeg. onnxruntime-web ставится в worker/ (npm install);
// без него и без ffmpeg тест пропускается. REELS_FACE_FRAMES_DIR — куда сохранить кадры «до/после».
const dir = dirname(fileURLToPath(import.meta.url));
const fixture = join(dir, "fixtures", "face-center.jpg");
const FFMPEG = process.env.REELS_TEST_FFMPEG || "ffmpeg";
const font = [
  process.env.REELS_TEST_FONT,
  "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
].find((file) => file && existsSync(file));
const ortAvailable = await import("onnxruntime-web").then(() => true, () => false);
const ffmpegAvailable = (() => {
  try {
    execFileSync(FFMPEG, ["-hide_banner", "-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const ready = ortAvailable && ffmpegAvailable && Boolean(font) && existsSync(fixture);
const HOOK = "Три ошибки, из-за которых твои рилсы никто не досматривает";

async function renderFrame(folder, name, { lines, position, fontsize }, input, image) {
  const hookFile = join(folder, `${name}-hook.txt`);
  await writeFile(hookFile, lines.join("\n"), "utf8");
  const lineFiles = [];
  for (let i = 0; i < lines.length; i += 1) {
    const file = join(folder, `${name}-line-${i}.txt`);
    await writeFile(file, lines[i], "utf8");
    lineFiles.push(file);
  }
  const filter = buildVideoFilter({ fontFile: font, hookTextFile: hookFile, hookLineFiles: lineFiles, lines, position, fontsize });
  const video = join(folder, `${name}.mp4`);
  execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", ...buildRenderArgs({ input, output: video, filter, image, seconds: 1 })]);
  const png = join(folder, `${name}.png`);
  execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", "0.5", "-i", video, "-frames:v", "1", png]);
  return png;
}

describe("face-aware hook with real detector and ffmpeg", () => {
  it.skipIf(!ready)("finds the face in the fixture and renders the hook below it", async () => {
    const folder = await mkdtemp(join(tmpdir(), "face-e2e-"));
    try {
      const detection = await detectFaces(fixture, { image: true, ffmpeg: FFMPEG, log: false });
      expect(detection?.faces[0]?.length).toBe(1);
      const face = detection.faces[0][0];
      // Лицо в середине кадра: старое место хука (центр) его закрывает.
      expect(face.y).toBeLessThan(FRAME_HEIGHT / 2);
      expect(face.y + face.h).toBeGreaterThan(FRAME_HEIGHT / 2);

      const placement = chooseHookPlacement({ hook: HOOK, detection });
      expect(placement.cost).toBe(0);
      expect(typeof placement.position).toBe("number");
      const rect = textRect({ lines: placement.lines, fontsize: placement.fontsize, centerY: placement.position });
      const padded = padFace(face);
      expect(rect.y >= padded.y + padded.h || rect.y + rect.h <= padded.y).toBe(true);

      const before = { lines: hookLines(HOOK), position: "center", fontsize: 64 };
      const beforePng = await renderFrame(folder, "before", before, fixture, true);
      const afterPng = await renderFrame(folder, "after", placement, fixture, true);
      expect(existsSync(beforePng) && existsSync(afterPng)).toBe(true);

      // Лицо на готовом кадре на месте: хук его не закрыл.
      const again = await detectFaces(afterPng, { image: true, ffmpeg: FFMPEG, log: false });
      expect(again?.faces[0]?.length).toBe(1);

      const out = process.env.REELS_FACE_FRAMES_DIR;
      if (out) {
        await mkdir(out, { recursive: true });
        execFileSync("cp", [beforePng, join(out, "face-text-before.png")]);
        execFileSync("cp", [afterPng, join(out, "face-text-after.png")]);
      }
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }, 60000);

  it.skipIf(!ready)("samples several frames of a video", async () => {
    const folder = await mkdtemp(join(tmpdir(), "face-e2e-video-"));
    try {
      const clip = join(folder, "clip.mp4");
      execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-loop", "1", "-t", "3", "-i", fixture, "-vf", "scale=540:960,format=yuv420p", "-r", "15", "-c:v", "libx264", "-preset", "ultrafast", clip]);
      const detection = await detectFaces(clip, { ffmpeg: FFMPEG, log: false });
      expect(detection?.frames).toBe(5);
      for (const faces of detection.faces) expect(faces).toHaveLength(1);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }, 60000);

  it.skipIf(!ffmpegAvailable)("returns null instead of throwing on a broken file", async () => {
    const folder = await mkdtemp(join(tmpdir(), "face-e2e-broken-"));
    try {
      const broken = join(folder, "broken.mp4");
      await writeFile(broken, "not a video");
      expect(await detectFaces(broken, { ffmpeg: FFMPEG, log: false })).toBeNull();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
