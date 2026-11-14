import { describe, expect, it } from "vitest";
import {
  DEMO_WATERMARK,
  WATERMARK_BOTTOM_RATIO,
  buildVideoFilter,
  demoWatermark,
  escapeFilterPath,
  hookFor,
  wrapHook,
} from "./overlay.mjs";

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
