import { describe, expect, it } from "vitest";
import {
  DEMO_WATERMARK,
  WATERMARK_BOTTOM_RATIO,
  HOOK_LINE_HEIGHT,
  MAX_HOOK_LINES,
  buildVideoFilter,
  demoWatermark,
  escapeFilterPath,
  hookFor,
  hookLayout,
  hookLines,
  overlayRegions,
  wrapHook,
} from "./overlay.mjs";
import { chooseTextStyle } from "./contrast.mjs";
import { analyzeRegions, stylesFromAnalysis } from "./analysis.mjs";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { parseFontMetrics, textExtent } from "./font-metrics.mjs";

const fontFile = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf";
const hookFile = "/tmp/reels-worker-test/hook-1.txt";
const watermarkFile = "/tmp/reels-worker-test/watermark-1.txt";

describe("worker overlay layout", () => {
  it("wraps a long hook on word boundaries and hard-breaks a long word", () => {
    expect(wrapHook("Напиши ГАЙД в комментариях прямо сейчас", 12)).toBe(
      "Напиши ГАЙД\nв\nкомментариях\nпрямо сейчас",
    );
    expect(wrapHook("one two three four", 8)).toBe("one two\nthree\nfour");
    expect(wrapHook("supercalifragilistic", 8)).toBe("supercal\nifragili\nstic");
    expect(wrapHook("  несколько\nслов  ")).toBe("несколько слов");
  });

  it("keeps a short hook on one line", () => {
    expect(wrapHook("Это меняет всё")).toBe("Это меняет всё");
  });

  it("places the hook in the vertical center for the whole clip", () => {
    const filter = buildVideoFilter({ fontFile, hookTextFile: hookFile });
    expect(filter).toContain("scale=1080:1920:force_original_aspect_ratio=increase");
    expect(filter).toContain("crop=1080:1920");
    expect(filter).toContain("y=(h-text_h)/2");
    expect(filter).toContain(`textfile=${hookFile}`);
    expect(filter).not.toMatch(/enable=/);
    expect(filter).not.toMatch(/between\(/);
    expect(filter).not.toMatch(/00:00:04/);
    expect(filter).not.toContain("subtitles=");
    expect(filter).not.toContain("watermark");
  });

  it("draws every hook line separately, centered, without ffmpeg 6.1+ options", () => {
    const lines = ["Напиши ГАЙД в", "комментариях", "и получи"];
    const lineFiles = lines.map((_, i) => `/tmp/reels-worker-test/hook-1-line-${i + 1}.txt`);
    const filter = buildVideoFilter({
      fontFile,
      hookTextFile: hookFile,
      hookLineFiles: lineFiles,
      lines,
      watermarkTextFile: watermarkFile,
    });
    // Debian 12 = ffmpeg 5.1: этих опций drawtext там нет, фильтр не инициализируется.
    for (const option of ["text_align", "y_align", "boxw=", "boxh=", "text_source", "fontsize_expr"]) {
      expect(filter).not.toContain(option);
    }
    expect(filter).not.toMatch(/boxborderw=\d+\|/);
    const draws = filter.split(",").filter((part) => part.startsWith("drawtext="));
    expect(draws).toHaveLength(1 + lines.length + 1);
    // Подложка: весь хук прозрачным цветом с рамкой, по центру кадра.
    expect(draws[0]).toContain(`textfile=${hookFile}`);
    expect(draws[0]).toContain("fontcolor=white@0");
    expect(draws[0]).toContain("box=1");
    expect(draws[0]).toContain("y=(h-text_h)/2");
    lineFiles.forEach((file, i) => {
      expect(draws[i + 1]).toContain(`textfile=${file}`);
      expect(draws[i + 1]).toContain("x=(w-text_w)/2");
      expect(draws[i + 1]).not.toContain("box=1");
    });
  });

  it("uses a fixed line pitch so lines without tall letters keep their baseline", () => {
    const layout = hookLayout(["ааа", "ДУЙ", "ооо"], null);
    expect(layout.pitch).toBe(HOOK_LINE_HEIGHT);
    expect(layout.lineY).toHaveLength(3);
    // Сдвиг базовой линии между строками — ровно шаг строки.
    const offsets = layout.lineY.map((y) => Number(/\+(\d+)-ascent$/.exec(y)?.[1]));
    expect(offsets[1] - offsets[0]).toBe(HOOK_LINE_HEIGHT);
    expect(offsets[2] - offsets[1]).toBe(HOOK_LINE_HEIGHT);
  });

  it("moves the hook to the top third when position=top", () => {
    const lines = ["Напиши ГАЙД в", "комментариях"];
    const lineFiles = ["/tmp/l1.txt", "/tmp/l2.txt"];
    const center = buildVideoFilter({ fontFile, hookTextFile: hookFile, hookLineFiles: lineFiles, lines });
    const top = buildVideoFilter({ fontFile, hookTextFile: hookFile, hookLineFiles: lineFiles, lines, position: "top" });
    expect(center).toContain("y=(h-text_h)/2");
    expect(top).toContain("y=h*0.22-text_h/2");
    expect(top).not.toContain("(h-text_h)/2");
    const regions = { center: overlayRegions({ lines }), top: overlayRegions({ lines, position: "top" }) };
    expect(regions.center.hook.y + regions.center.hook.h / 2).toBeCloseTo(960, -1);
    expect(regions.top.hook.y + regions.top.hook.h / 2).toBeCloseTo(1920 * 0.22, -1);
    expect(regions.center.watermark).toBeUndefined();
    const withMark = overlayRegions({ lines, watermark: true }).watermark;
    expect(withMark.y + withMark.h).toBeCloseTo(1920 * 0.89 + 14, 0);
  });

  it("applies the chosen text style to the hook and watermark", () => {
    const light = chooseTextStyle({ mean: 240, std: 3, p10: 235, p90: 245, min: 230, max: 250, count: 10 });
    const filter = buildVideoFilter({
      fontFile, hookTextFile: hookFile, hookLineFiles: ["/tmp/l1.txt"], lines: ["Это меняет всё"],
      watermarkTextFile: watermarkFile, styles: { hook: light, watermark: chooseTextStyle(null, { kind: "watermark" }) },
    });
    expect(filter).toContain("fontcolor=0x111111");
    expect(filter).toContain("boxcolor=white@0.6");
    expect(filter).toContain("bordercolor=white@0.6");
    expect(filter).toContain("boxcolor=black@0.4"); // водяной знак — запасной стиль
  });

  it("splits a hook into a bounded number of lines", () => {
    expect(hookLines("Это меняет всё")).toEqual(["Это меняет всё"]);
    expect(hookLines("Напиши ГАЙД в комментариях прямо сейчас", 12)).toEqual(["Напиши ГАЙД", "в", "комментариях", "прямо сейчас"]);
    const many = hookLines(Array.from({ length: 40 }, () => "слово").join(" "));
    expect(many).toHaveLength(MAX_HOOK_LINES);
    expect(many.at(-1)?.endsWith("…")).toBe(true);
  });

  it("puts the demo watermark 11% from the bottom when a mark is provided", () => {
    const filter = buildVideoFilter({
      fontFile,
      hookTextFile: hookFile,
      watermarkTextFile: watermarkFile,
    });
    expect(WATERMARK_BOTTOM_RATIO).toBe(0.11);
    expect(filter).toContain(`y=h-text_h-h*${WATERMARK_BOTTOM_RATIO}`);
    expect(filter).toContain(`textfile=${watermarkFile}`);
    expect(filter).toContain("box=1");
    expect(filter).toContain("boxcolor=black@0.45");
    expect(filter).toContain("boxcolor=black@0.4");
  });

  it("escapes special characters in font and text file paths", () => {
    expect(escapeFilterPath("/tmp/a:b/c'd")).toBe("/tmp/a\\:b/c\\'d");
    const filter = buildVideoFilter({
      fontFile: "/tmp/font:name.ttf",
      hookTextFile: hookFile,
    });
    expect(filter).toContain("fontfile=/tmp/font\\:name.ttf");
  });

  it("keeps the hook fallback phrases and localized watermark copy", () => {
    expect(hookFor(1)).toBe("Сохрани, чтобы не потерять");
    expect(hookFor(6)).toBe("Сохрани, чтобы не потерять");
    expect(demoWatermark("ru")).toBe(DEMO_WATERMARK.ru);
    expect(demoWatermark("en")).toBe("Clever Reels · demo");
    expect(demoWatermark(undefined)).toBe("Хитрые Reels · демо");
  });
});

const FFMPEG = process.env.REELS_TEST_FFMPEG || "ffmpeg";
const TEST_FONT = [process.env.REELS_TEST_FONT, fontFile].find((file) => file && existsSync(file));
function ffmpegWorks() {
  try {
    execFileSync(FFMPEG, ["-hide_banner", "-version"], { stdio: "ignore" });
    return Boolean(TEST_FONT);
  } catch {
    return false;
  }
}

describe("font metrics", () => {
  it.skipIf(!TEST_FONT)("reads glyph bounds from the worker font", async () => {
    const metrics = parseFontMetrics(await readFile(TEST_FONT));
    const tall = textExtent(metrics, "ДУЙ", 64);
    const flat = textExtent(metrics, "ааа", 64);
    expect(tall.ascent).toBeGreaterThan(flat.ascent);
    expect(tall.descent).toBeLessThan(flat.descent);
    expect(tall.height).toBeGreaterThan(60);
    expect(textExtent(metrics, "   ", 64)).toBeNull();
  });
});

// Настоящий прогон filtergraph. На CI с ffmpeg 5.1 (REELS_TEST_FFMPEG) ловит опции из новых версий.
describe("worker overlay with real ffmpeg", () => {
  it.skipIf(!ffmpegWorks())("renders a clip with the hook and demo watermark", async () => {
    const dir = await mkdtemp(join(tmpdir(), "overlay-ffmpeg-"));
    try {
      const metrics = parseFontMetrics(await readFile(TEST_FONT));
      const lines = hookLines("Напиши ГАЙД в комментариях и получи чек-лист");
      const hookTextFile = join(dir, "hook.txt");
      await writeFile(hookTextFile, lines.join("\n"));
      const hookLineFiles = [];
      for (const [i, line] of lines.entries()) {
        const file = join(dir, `line-${i}.txt`);
        await writeFile(file, line);
        hookLineFiles.push(file);
      }
      const watermarkTextFile = join(dir, "wm.txt");
      await writeFile(watermarkTextFile, demoWatermark("ru"));
      const filter = buildVideoFilter({ fontFile: TEST_FONT, hookTextFile, hookLineFiles, lines, metrics, watermarkTextFile });
      const out = join(dir, "out.mp4");
      execFileSync(FFMPEG, [
        "-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", "testsrc2=s=720x1280:r=10:d=1",
        "-vf", filter, "-c:v", "libx264", "-preset", "ultrafast", out,
      ]);
      expect(existsSync(out)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 30000);
});

// Автоконтраст на настоящем ffmpeg: белый, тёмный и пёстрый фон.
describe("auto contrast with real ffmpeg", () => {
  const FFPROBE = process.env.REELS_TEST_FFPROBE || "ffprobe";
  const cases = [
    { name: "light", source: "color=white:s=720x1280:r=10:d=2", expected: "light" },
    { name: "dark", source: "color=0x101018:s=720x1280:r=10:d=2", expected: "dark" },
    { name: "busy", source: "testsrc2=s=720x1280:r=10:d=2", expected: "busy" },
  ];
  for (const testCase of cases) {
    it.skipIf(!ffmpegWorks())(`picks the ${testCase.expected} style and renders it`, async () => {
      const dir = await mkdtemp(join(tmpdir(), "contrast-ffmpeg-"));
      try {
        const source = join(dir, "source.mp4");
        execFileSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", testCase.source, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", source]);
        const metrics = parseFontMetrics(await readFile(TEST_FONT));
        const lines = hookLines("Напиши ГАЙД в комментариях");
        const analysis = await analyzeRegions(source, overlayRegions({ lines, metrics, watermark: true }), { ffmpeg: FFMPEG, ffprobe: FFPROBE });
        expect(analysis?.hook).toBeTruthy();
        const styles = stylesFromAnalysis(analysis);
        expect(styles.hook.name).toBe(testCase.expected);
        expect(styles.hook.contrast).toBeGreaterThanOrEqual(4.5);
        const hookTextFile = join(dir, "hook.txt");
        await writeFile(hookTextFile, lines.join("\n"));
        const hookLineFiles = [];
        for (const [i, line] of lines.entries()) {
          const file = join(dir, `line-${i}.txt`);
          await writeFile(file, line);
          hookLineFiles.push(file);
        }
        const watermarkTextFile = join(dir, "wm.txt");
        await writeFile(watermarkTextFile, demoWatermark("ru"));
        const out = join(dir, "out.mp4");
        execFileSync(FFMPEG, [
          "-hide_banner", "-loglevel", "error", "-y", "-i", source,
          "-vf", buildVideoFilter({ fontFile: TEST_FONT, hookTextFile, hookLineFiles, lines, metrics, watermarkTextFile, styles }),
          "-c:v", "libx264", "-preset", "ultrafast", out,
        ]);
        expect(existsSync(out)).toBe(true);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }, 30000);
  }
});
