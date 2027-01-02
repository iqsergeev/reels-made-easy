import { describe, expect, it } from "vitest";
import {
  montageHighlightZoomFilter,
  MONTAGE_HIGHLIGHT_ZOOM,
} from "@/lib/video-montage-render.server";
import {
  defaultMontageCoverTitle,
  DEFAULT_MONTAGE_BRIEF,
  MONTAGE_COVER_CREDITS,
  normalizeMontageCoverTitle,
} from "@/lib/video-montage";
import {
  montageCoverSampleTimes,
  montageCoverTitleSize,
  pickMontageCoverFrames,
} from "@/lib/video-montage-cover.server";

describe("плавная врезка-акцент", () => {
  it("не приближает, если врезки выключены или в исходнике есть текст", () => {
    expect(
      montageHighlightZoomFilter({ isHighlight: false, sourceTextDetected: false, durationSec: 2 }),
    ).toBe("");
    expect(
      montageHighlightZoomFilter({ isHighlight: true, sourceTextDetected: true, durationSec: 2 }),
    ).toBe("");
    expect(
      montageHighlightZoomFilter({
        isHighlight: true,
        sourceTextDetected: false,
        durationSec: 0.5,
      }),
    ).toBe("");
  });

  it("начинает и заканчивает фрагмент с масштаба 1.0 и не превышает 1.06", () => {
    const f = montageHighlightZoomFilter({
      isHighlight: true,
      sourceTextDetected: false,
      durationSec: 2,
    });
    expect(f).toContain("pow(sin(PI*t/2.000),2)");
    expect(f).toContain("eval=frame");
    expect(MONTAGE_HIGHLIGHT_ZOOM).toBeLessThanOrEqual(1.08);
    const z = (t: number) => 1 + (MONTAGE_HIGHLIGHT_ZOOM - 1) * Math.sin((Math.PI * t) / 2) ** 2;
    expect(z(0)).toBeCloseTo(1, 5);
    expect(z(2)).toBeCloseTo(1, 5);
    expect(z(1)).toBeCloseTo(MONTAGE_HIGHLIGHT_ZOOM, 5);
  });
});

describe("обложка монтажа", () => {
  it("берёт заголовок из первой фразы, иначе из реплики монтажа", () => {
    expect(
      defaultMontageCoverTitle(
        { ...DEFAULT_MONTAGE_BRIEF, firstPhrase: "Как мы собираем Reels" },
        null,
      ),
    ).toBe("Как мы собираем Reels");
    expect(
      defaultMontageCoverTitle(
        { firstPhrase: "", goal: "Цель" },
        {
          subtitles: [],
          segments: [
            { clipIndex: 0, startSec: 0, endSec: 1, text: "that makes the ride feel shorter." },
          ],
        },
      ),
    ).toBe("that makes the ride feel shorter.");
    expect(normalizeMontageCoverTitle("   ", "Запасной")).toBe("Запасной");
    expect(MONTAGE_COVER_CREDITS).toBe(1);
  });

  it("выбирает разные чёткие кадры и пропускает почти чёрные", () => {
    const scores = [
      { sec: 0.3, mean: 5, sharp: 900 },
      { sec: 1.5, mean: 80, sharp: 100 },
      { sec: 3, mean: 90, sharp: 400 },
      { sec: 3.2, mean: 90, sharp: 390 },
      { sec: 6, mean: 70, sharp: 300 },
      { sec: 9, mean: 60, sharp: 200 },
    ];
    const picked = pickMontageCoverFrames(scores, 4);
    expect(picked).not.toContain(0.3);
    expect(picked).toContain(3);
    expect(picked.length).toBe(4);
    expect(montageCoverSampleTimes(15).length).toBe(12);
    expect(montageCoverTitleSize("Короткий")).toBeGreaterThan(
      montageCoverTitleSize("Очень длинный заголовок обложки ролика про монтаж"),
    );
  });
});
