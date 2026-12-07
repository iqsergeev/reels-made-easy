import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  FRAME_HEIGHT,
  SCENARIO_BLOCK_GAP,
  SCENARIO_BLOCK_MAX_HEIGHT,
  SCENARIO_OVERLAY_ALIGN,
  buildRenderArgs,
  buildScenarioBlocksFilter,
  scenarioBlocksPlacement,
  scenarioParagraphs,
  scenarioTextXExpr,
} from "./overlay.mjs";
import { layoutScenarioPreview, SCENARIO_STACK_Y_SHIFT_RATIO } from "./scenario-layout.mjs";
import { musicMixArgs, parseMediaProbe, mixMusic, probeMedia } from "./music-mix.mjs";
import { embedCaption, embedVideoUrl, frameArgs } from "./scenario-collector.mjs";

const P = [
  "Брат за столом спросил, сколько я зарабатываю, а жена ответила за меня. Назвала вдвое меньше. Я сказал при всей родне: «Ну спасибо. Опозорила».",
  "Она молча положила руку мне на колено.",
  "А через полчаса брат встал с бокалом, и я понял, зачем она это сделала…",
];

describe("scenario paragraphs on the video", () => {
  it("reads hook_paragraphs from the claim, max 3, with short dashes", () => {
    expect(scenarioParagraphs({ hook_paragraphs: ["  a  b ", "", "c – d", "e", "f"] })).toEqual(["a b", "c - d", "e"]);
    expect(scenarioParagraphs({ hook_text: "x" })).toEqual([]);
  });

  it("stacks three separate plates in the left column, a little below center", () => {
    const placed = scenarioBlocksPlacement(P);
    expect(placed.blocks).toHaveLength(3);
    expect(placed.align).toBe("left");
    expect(placed.align).toBe(SCENARIO_OVERLAY_ALIGN);
    expect(placed.total).toBeLessThanOrEqual(SCENARIO_BLOCK_MAX_HEIGHT);
    const centers = placed.blocks.map((b) => b.center);
    expect(centers[0]).toBeLessThan(centers[1]);
    expect(centers[1]).toBeLessThan(centers[2]);
    expect(centers[0]).toBeGreaterThan(0);
    expect(centers[2]).toBeLessThan(FRAME_HEIGHT);
    const mid = (centers[0] + centers[2]) / 2;
    expect(mid).toBeGreaterThan(FRAME_HEIGHT / 2);
    expect(SCENARIO_BLOCK_GAP).toBe(40);
    expect(SCENARIO_STACK_Y_SHIFT_RATIO).toBe(0.05);
    expect(placed.blocks.map((b) => b.lines.join(" "))).toEqual(P);
  });

  it("switches A (right) and B (left) with one align option", () => {
    const right = scenarioTextXExpr("right");
    const left = scenarioTextXExpr("left");
    expect(right).toMatch(/-text_w$/);
    expect(left).toMatch(/^\d+$/);
    expect(Number(left)).toBeLessThan(200);
    const a = layoutScenarioPreview(P, { align: "right" });
    const b = layoutScenarioPreview(P, { align: "left" });
    expect(a.align).toBe("right");
    expect(b.align).toBe("left");
    expect(a.blocks[0].x).toBeGreaterThan(b.blocks[0].x);
    expect(a.blocks.map((x) => x.lines)).toEqual(b.blocks.map((x) => x.lines));
    // Правые края A совпадают, левые края B совпадают.
    const aRights = a.blocks.map((x) => x.x + x.w);
    const bLefts = b.blocks.map((x) => x.x);
    expect(new Set(aRights).size).toBe(1);
    expect(new Set(bLefts).size).toBe(1);
  });

  it("preview layout matches worker placement without font metrics", () => {
    const preview = layoutScenarioPreview(P);
    const placed = scenarioBlocksPlacement(P);
    expect(preview.fontsize).toBe(placed.fontsize);
    expect(preview.blocks.map((b) => b.lines)).toEqual(placed.blocks.map((b) => b.lines));
    expect(preview.blocks.map((b) => b.center)).toEqual(placed.blocks.map((b) => b.center));
  });

  it("one plate per paragraph in the ffmpeg filter (ffmpeg 5.1 options only)", () => {
    const placed = scenarioBlocksPlacement(P);
    const blocks = placed.blocks.map((b, i) => ({ ...b, textFile: `/p${i}.txt`, lineFiles: b.lines.map((_, l) => `/p${i}-${l}.txt`) }));
    const filter = buildScenarioBlocksFilter({ fontFile: "/f.ttf", blocks, fontsize: placed.fontsize });
    expect(filter.match(/box=1/g)).toHaveLength(3);
    expect(filter).not.toMatch(/text_align|y_align|boxw=/);
    expect(filter).toContain("boxcolor=white@1");
    expect(filter).toContain(`x=${scenarioTextXExpr("left")}`);
    expect(filter).not.toContain("x=(w-text_w)/2");
    const rightFilter = buildScenarioBlocksFilter({ fontFile: "/f.ttf", blocks, fontsize: placed.fontsize, align: "right" });
    expect(rightFilter).toContain(`x=${scenarioTextXExpr("right")}`);
  });
});

describe("trend track mixing", () => {
  it("trims to the reel, fades out, keeps the video stream", () => {
    const args = musicMixArgs({ video: "v.mp4", track: "t.mp3", output: "o.mp4", duration: 9, hasAudio: true });
    const filter = args[args.indexOf("-filter_complex") + 1];
    expect(filter).toContain("atrim=0:9.000");
    expect(filter).toContain("afade=t=out:st=7.500:d=1.500");
    expect(filter).toContain("amix=inputs=2");
    expect(args).toContain("copy");
    expect(args.at(-1)).toBe("o.mp4");
    const silent = musicMixArgs({ video: "v.mp4", track: "t.mp3", output: "o.mp4", duration: 9, hasAudio: false });
    expect(silent[silent.indexOf("-filter_complex") + 1]).not.toContain("amix");
  });

  it("parses ffprobe json", () => {
    expect(parseMediaProbe('{"streams":[{"codec_type":"video"},{"codec_type":"audio"}],"format":{"duration":"8.5"}}')).toEqual({ duration: 8.5, hasAudio: true });
    expect(parseMediaProbe("oops")).toEqual({ duration: null, hasAudio: false });
  });
});

describe("collector", () => {
  it("takes the mp4 link and the caption from the embed page", () => {
    const html =
      'x video_url\\":\\"https:\\/\\/cdn.example\\/v.mp4?a=1\\u0026b=2\\" y <div class="Caption"><a class="CaptionUsername" href="#">nick</a><br /><br />ЗАГОЛОВОК &amp; ещё<br /><br />1️⃣ Текст #тег<div class="CaptionComments">';
    expect(embedVideoUrl(html)).toBe("https://cdn.example/v.mp4?a=1&b=2");
    expect(embedCaption(html)).toBe("ЗАГОЛОВОК & ещё\n\n1️⃣ Текст #тег");
    expect(frameArgs("u", "o.jpg")).toContain("0.5");
  });
});

// Настоящий ffmpeg: ролик с тремя плашками и вшитым треком. Без ffmpeg или шрифта - пропускаем.
const FONT = ["/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"].find((f) => existsSync(f));
let hasFfmpeg = false;
try {
  execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  hasFfmpeg = true;
} catch {
  hasFfmpeg = false;
}

describe.skipIf(!hasFfmpeg || !FONT)("real render", () => {
  it("renders three plates and mixes a faded track of the reel length", async () => {
    const dir = await mkdtemp(join(tmpdir(), "scn-"));
    try {
      const src = join(dir, "src.mp4");
      const track = join(dir, "track.m4a");
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=720x1280:rate=30:duration=4", "-f", "lavfi", "-i", "sine=frequency=300:duration=4", "-shortest", "-c:v", "libx264", "-c:a", "aac", src]);
      execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=600:duration=2", "-c:a", "aac", track]);
      const placed = scenarioBlocksPlacement(P);
      const blocks = [];
      for (const [i, b] of placed.blocks.entries()) {
        const textFile = join(dir, `p${i}.txt`);
        await writeFile(textFile, b.lines.join("\n"));
        const lineFiles = [];
        for (const [l, line] of b.lines.entries()) {
          const f = join(dir, `p${i}-${l}.txt`);
          await writeFile(f, line);
          lineFiles.push(f);
        }
        blocks.push({ ...b, textFile, lineFiles });
      }
      const out = join(dir, "reel.mp4");
      const filter = buildScenarioBlocksFilter({ fontFile: FONT, blocks, fontsize: placed.fontsize });
      execFileSync("ffmpeg", buildRenderArgs({ input: src, output: out, filter }), { stdio: "ignore" });
      const mixed = await mixMusic({ video: out, track, output: join(dir, "mixed.mp4") });
      const info = await probeMedia(mixed);
      expect(info.hasAudio).toBe(true);
      expect(info.duration).toBeGreaterThan(3.5);
      expect(info.duration).toBeLessThan(4.6);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
