import { describe, expect, it } from "vitest";
import {
  buildSilentMusicMontagePlan,
  DEFAULT_MONTAGE_BRIEF,
  estimateMontageCredits,
  estimateMontageReeditCredits,
  MONTAGE_MAX_CLIP_BYTES,
  MONTAGE_MAX_CLIPS,
  normalizeMontageBrief,
  trimSubtitlesForWindow,
  validateMontageClips,
} from "@/lib/video-montage";
import { buildAssSubtitles, SUBTITLE_STYLES } from "@/lib/video-subtitles";

describe("video-montage pricing & validation", () => {
  it("рассчитывает стоимость прозрачно с минимумом 4 кредита", () => {
    const p3 = estimateMontageCredits({
      totalDurationSec: 20,
      includeSubtitles: true,
      includeInserts: true,
      includeMusic: true,
    });
    expect(p3.minutesCounted).toBe(1);
    expect(p3.total).toBe(9);

    const pMin = estimateMontageCredits({
      totalDurationSec: 10,
      includeSubtitles: false,
      includeInserts: false,
      includeMusic: false,
    });
    expect(pMin.total).toBe(5);

    const pLong = estimateMontageCredits({
      totalDurationSec: 180,
      includeSubtitles: true,
      includeInserts: false,
      includeMusic: true,
    });
    expect(pLong.minutesCounted).toBe(3);
    expect(pLong.total).toBe(11);

    expect(estimateMontageReeditCredits()).toBe(2);
  });

  it("валидирует количество клипов, размер и суммарную длительность", () => {
    expect(validateMontageClips([]).ok).toBe(false);

    const tooMany = Array.from({ length: MONTAGE_MAX_CLIPS + 1 }, (_, i) => ({
      id: `c-${i}`,
      storagePath: `u/montage/b/${i}.mp4`,
      fileName: `clip${i}.mp4`,
      durationSec: 5,
      sizeBytes: 1000,
      order: i,
    }));
    expect(validateMontageClips(tooMany).ok).toBe(false);

    const tooBig = [
      {
        id: "c-1",
        storagePath: "u/montage/b/1.mp4",
        fileName: "huge.mp4",
        durationSec: 10,
        sizeBytes: MONTAGE_MAX_CLIP_BYTES + 1,
        order: 0,
      },
    ];
    expect(validateMontageClips(tooBig).ok).toBe(false);

    const valid = [
      {
        id: "c-1",
        storagePath: "u/montage/b/1.mp4",
        fileName: "ex1.mp4",
        durationSec: 7.8,
        sizeBytes: 2_000_000,
        order: 0,
      },
      {
        id: "c-2",
        storagePath: "u/montage/b/2.mp4",
        fileName: "ex2.mp4",
        durationSec: 6.8,
        sizeBytes: 2_000_000,
        order: 1,
      },
    ];
    const okRes = validateMontageClips(valid);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) expect(okRes.totalDurationSec).toBeCloseTo(14.6, 1);
  });

  it("строит план музыкального монтажа, когда речи нет", () => {
    const brief = normalizeMontageBrief({
      ...DEFAULT_MONTAGE_BRIEF,
      firstPhrase: "Как собрать Reels за минуту",
      goal: "Напиши ХОЧУ в директ",
      pace: "dynamic",
    });
    const plan = buildSilentMusicMontagePlan([7.8, 6.8, 5.3], brief);
    expect(plan.segments.length).toBeGreaterThanOrEqual(3);
    expect(plan.totalDurationSec).toBeGreaterThan(5);
    expect(plan.subtitles.length).toBe(2);
    expect(plan.subtitles[0]!.text).toContain("Как собрать Reels");
  });

  it("сдвигает и обрезает субтитры при тримминге", () => {
    const subs = [
      { id: "1", startSec: 0.5, endSec: 2.5, text: "Первая фраза" },
      { id: "2", startSec: 3.0, endSec: 5.5, text: "Вторая фраза" },
    ];
    const trimmed = trimSubtitlesForWindow(subs, 1.5, 4.5);
    expect(trimmed).toHaveLength(2);
    expect(trimmed[0]!.startSec).toBe(0);
    expect(trimmed[0]!.endSec).toBe(1);
    expect(trimmed[1]!.startSec).toBe(1.5);
    expect(trimmed[1]!.endSec).toBe(3);
  });

  it("поддерживает все 6 стилей субтитров и первую фразу в безопасной зоне Reels", () => {
    expect(SUBTITLE_STYLES.length).toBe(6);
    const ass = buildAssSubtitles(
      [{ id: "s1", startSec: 0.2, endSec: 2.0, text: "Привет мир" }],
      "karaoke",
      { playResX: 1080, playResY: 1920, openingHook: { text: "Заголовок хука", durationSec: 2.4 } },
    );
    expect(ass).toContain("Style: Hook");
    expect(ass).toContain("Заголовок хука");
    expect(ass).toContain("ПРИВЕТ");
    expect(ass).toContain(",140,444,1");
  });
});
