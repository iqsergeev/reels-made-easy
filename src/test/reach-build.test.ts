import { describe, expect, it } from "vitest";
import { filterSignedBackings, nextReachWaveTotal, reachBuildBar } from "@/lib/reach-build";
import { ru } from "@/lib/cabinet-i18n/ru";
import { en } from "@/lib/cabinet-i18n/en";

describe("reachBuildBar", () => {
  it("is hidden when nothing is in work", () => {
    expect(reachBuildBar({ inWork: 0, waveTotal: 2 })).toEqual({
      visible: false,
      count: 0,
      determinate: false,
      done: 0,
      total: 0,
      percent: null,
    });
  });

  it("is indeterminate when the wave size is unknown or nothing has started", () => {
    expect(reachBuildBar({ inWork: 2 }).determinate).toBe(false);
    expect(reachBuildBar({ inWork: 2, waveTotal: 2, processing: 0 }).determinate).toBe(false);
  });

  it("computes percent once some reels are done or being edited", () => {
    expect(reachBuildBar({ inWork: 1, waveTotal: 4, processing: 1 })).toMatchObject({
      visible: true,
      determinate: true,
      done: 3,
      total: 4,
      percent: 88,
    });
    expect(reachBuildBar({ inWork: 2, waveTotal: 4, processing: 0 })).toMatchObject({
      determinate: true,
      done: 2,
      percent: 50,
    });
  });
});

describe("nextReachWaveTotal", () => {
  it("grows with new work and resets when everything is done", () => {
    expect(nextReachWaveTotal(0, 3)).toBe(3);
    expect(nextReachWaveTotal(3, 5)).toBe(5);
    expect(nextReachWaveTotal(5, 2)).toBe(5);
    expect(nextReachWaveTotal(5, 0)).toBe(0);
  });
});

describe("filterSignedBackings", () => {
  it("keeps only files with a signed url", () => {
    const items = [{ path: "u/a.mp4" }, { path: "u/b.mp4" }, { path: "u/c.mp4" }];
    expect(
      filterSignedBackings(items, [
        { path: "u/a.mp4", signedUrl: "https://x/a" },
        { path: "u/b.mp4", signedUrl: null },
        { path: "u/c.mp4" },
      ]),
    ).toEqual([{ path: "u/a.mp4" }]);
  });
});

describe("reach progress copy", () => {
  it("uses a short dash only and no «партия»", () => {
    const strings = [
      ru.reach.processingBar,
      ru.reach.building(2),
      ru.reach.buildProgress(1, 2),
      en.reach.processingBar,
      en.reach.building(2),
      en.reach.buildProgress(1, 2),
      ru.backings.countLine(3),
      ru.backings.dropHint,
      ru.backings.someSkipped(2),
      ru.backings.tooMany(24),
      en.backings.countLine(3),
      en.backings.dropHint,
    ];
    for (const s of strings) expect(s).not.toMatch(/[\u2013\u2014]|парти/i);
    expect(ru.reach.processingBar).toBe("Обрабатывается");
    expect(ru.reach.building(2)).toBe("Собираем 2 охватных ролика");
  });
});
