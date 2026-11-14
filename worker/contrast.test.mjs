import { describe, expect, it } from "vitest";
import {
  BASE_STYLES,
  BUSY_SPREAD,
  DARK_MAX_LUMA,
  LIGHT_MIN_LUMA,
  MAX_BOX_ALPHA,
  TARGET_CONTRAST,
  chooseTextStyle,
  classifyBackground,
  contrastRatio,
  drawtextColors,
  lumaStats,
  worstContrast,
} from "./contrast.mjs";

const flat = (v) => ({ mean: v, std: 0, p10: v, p90: v, min: v, max: v, count: 100 });

describe("text contrast decision", () => {
  it("computes WCAG contrast ratios", () => {
    expect(contrastRatio(255, 0)).toBeCloseTo(21, 1);
    expect(contrastRatio(128, 128)).toBe(1);
    expect(contrastRatio(0, 255)).toBeCloseTo(contrastRatio(255, 0));
  });

  it("summarises pixels with percentiles", () => {
    const stats = lumaStats([...Array(90).fill(10), ...Array(10).fill(250)]);
    expect(stats.p10).toBe(10);
    expect(stats.max).toBe(250);
    expect(stats.mean).toBeCloseTo(34, 0);
    expect(lumaStats([])).toBeNull();
  });

  it("classifies dark, light and busy backgrounds", () => {
    expect(classifyBackground(flat(20))).toBe("dark");
    expect(classifyBackground(flat(DARK_MAX_LUMA))).toBe("dark");
    expect(classifyBackground(flat(230))).toBe("light");
    expect(classifyBackground(flat(LIGHT_MIN_LUMA))).toBe("light");
    expect(classifyBackground(flat(140))).toBe("busy"); // средний серый
    expect(classifyBackground({ ...flat(60), p10: 10, p90: 10 + BUSY_SPREAD + 1 })).toBe("busy");
    expect(classifyBackground(null)).toBe("dark");
  });

  it("keeps the current look on a dark background and as a fallback", () => {
    const dark = chooseTextStyle(flat(15));
    expect(dark.name).toBe("dark");
    expect(dark.boxAlpha).toBe(BASE_STYLES.dark.boxAlpha);
    expect(drawtextColors(dark)).toEqual({ fontcolor: "white", boxcolor: "black@0.45", bordercolor: "black@0.85", borderw: 4 });
    const fallback = chooseTextStyle(null);
    expect(fallback.fallback).toBe(true);
    expect(drawtextColors(fallback).boxcolor).toBe("black@0.45");
    expect(drawtextColors(chooseTextStyle(null, { kind: "watermark" })).boxcolor).toBe("black@0.4");
  });

  it("uses dark text on a light box over a light background", () => {
    const style = chooseTextStyle(flat(245));
    expect(style.name).toBe("light");
    const colors = drawtextColors(style);
    expect(colors.fontcolor).toBe("0x111111");
    expect(colors.boxcolor.startsWith("white@")).toBe(true);
  });

  it("thickens the box on a busy background", () => {
    const style = chooseTextStyle({ mean: 128, std: 70, p10: 20, p90: 235, min: 0, max: 255, count: 100 });
    expect(style.name).toBe("busy");
    expect(style.boxAlpha).toBeGreaterThanOrEqual(BASE_STYLES.busy.boxAlpha);
    expect(style.borderw).toBeGreaterThan(BASE_STYLES.dark.borderw);
  });

  it("reaches the target contrast for any background range", () => {
    for (let lo = 0; lo <= 255; lo += 15) {
      for (let hi = lo; hi <= 255; hi += 15) {
        const stats = { mean: (lo + hi) / 2, std: (hi - lo) / 3, p10: lo, p90: hi, min: lo, max: hi, count: 100 };
        const style = chooseTextStyle(stats);
        expect(style.boxAlpha).toBeLessThanOrEqual(MAX_BOX_ALPHA);
        expect(worstContrast(style, lo, hi)).toBeGreaterThanOrEqual(TARGET_CONTRAST);
        expect(style.contrast).toBeGreaterThanOrEqual(TARGET_CONTRAST);
      }
    }
  });

  it("raises box opacity when the default is not enough", () => {
    // Высокая цель: дефолтной плотности не хватает, подложка должна стать плотнее.
    const style = chooseTextStyle(flat(110), { target: 12 });
    expect(style.boxAlpha).toBeGreaterThan(BASE_STYLES.dark.boxAlpha);
  });
});
