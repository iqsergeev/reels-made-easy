import { describe, expect, it } from "vitest";
import {
  CLIP_MAX_SEC,
  CLIP_MIN_SEC,
  checkInfo,
  classifyYtdlpError,
  clipCount,
  clipRenderArgs,
  heatmapPerSecond,
  parseJson3,
  pickHighlights,
  pickSubtitleLang,
  scoreSeconds,
  speechPerSecond,
  transcriptFor,
} from "./video-cuts.mjs";

describe("video cuts: highlights", () => {
  it("picks non-overlapping 10-30 s windows around the loudest parts", () => {
    const seconds = 600;
    const loud = Array.from({ length: seconds }, (_, t) =>
      (t >= 100 && t < 120) || (t >= 400 && t < 425) ? -5 : -40,
    );
    const scores = scoreSeconds({ seconds, heat: null, loudness: loud, speech: null });
    const moments = pickHighlights({ duration: seconds, scores, count: 3 });
    expect(moments).toHaveLength(3);
    for (const m of moments) {
      expect(m.end - m.start).toBeGreaterThanOrEqual(CLIP_MIN_SEC);
      expect(m.end - m.start).toBeLessThanOrEqual(CLIP_MAX_SEC);
    }
    for (let i = 1; i < moments.length; i += 1)
      expect(moments[i].start).toBeGreaterThanOrEqual(moments[i - 1].end);
    expect(moments.some((m) => m.start <= 105 && m.end >= 115)).toBe(true);
    expect(moments.some((m) => m.start <= 405 && m.end >= 420)).toBe(true);
  });

  it("prefers the YouTube most-replayed heatmap", () => {
    const seconds = 300;
    const heatmap = Array.from({ length: 100 }, (_, i) => ({
      start_time: i * 3,
      end_time: i * 3 + 3,
      value: i >= 60 && i < 66 ? 1 : 0.1,
    }));
    const heat = heatmapPerSecond(heatmap, seconds);
    const scores = scoreSeconds({ seconds, heat, loudness: null, speech: null });
    const [first] = pickHighlights({ duration: seconds, scores, count: 1 });
    expect(first.start).toBeGreaterThanOrEqual(178);
    expect(first.end).toBeLessThanOrEqual(200);
  });

  it("returns nothing for a source shorter than 10 s and caps clip count", () => {
    expect(pickHighlights({ duration: 8, scores: new Array(8).fill(1), count: 3 })).toEqual([]);
    expect(clipCount(30)).toBe(1);
    expect(clipCount(120)).toBe(3);
    expect(clipCount(300)).toBe(4);
    expect(clipCount(3600)).toBe(5);
  });

  it("snaps borders to subtitle cues", () => {
    const seconds = 200;
    const loud = Array.from({ length: seconds }, (_, t) => (t >= 50 && t < 66 ? -5 : -40));
    const cues = [
      { start: 49.2, end: 55, text: "a" },
      { start: 55, end: 66.8, text: "b" },
    ];
    const scores = scoreSeconds({
      seconds,
      heat: null,
      loudness: loud,
      speech: speechPerSecond(cues, seconds),
    });
    const [m] = pickHighlights({ duration: seconds, scores, cues, count: 1 });
    expect(m.start).toBe(49.2);
    expect(m.end).toBe(66.8);
  });
});

describe("video cuts: parsing", () => {
  it("parses json3 subtitles and builds a transcript without rolling repeats", () => {
    const cues = parseJson3(
      JSON.stringify({
        events: [
          { tStartMs: 1000, dDurationMs: 2000, segs: [{ utf8: "привет " }, { utf8: "мир" }] },
          { tStartMs: 3000, dDurationMs: 1000, segs: [{ utf8: "мир как дела" }] },
          { tStartMs: 5000, dDurationMs: 0, segs: [{ utf8: "x" }] },
        ],
      }),
    );
    expect(cues).toHaveLength(2);
    expect(transcriptFor(cues, 0, 10)).toBe("привет мир как дела");
  });

  it("classifies yt-dlp errors", () => {
    expect(classifyYtdlpError("ERROR: [youtube] x: Sign in to confirm you’re not a bot")).toBe(
      "download_blocked",
    );
    expect(classifyYtdlpError("ERROR: [youtube] x: Private video")).toBe("unavailable");
    expect(classifyYtdlpError("ERROR: something else")).toBe("other");
  });

  it("checks duration and live streams", () => {
    expect(() => checkInfo({ duration: 5 })).toThrow();
    expect(() => checkInfo({ duration: 20000 })).toThrow();
    expect(() => checkInfo({ duration: 100, is_live: true })).toThrow();
    expect(checkInfo({ duration: 100 })).toBe(100);
  });

  it("prefers original-language subtitles", () => {
    expect(
      pickSubtitleLang({ language: "en", automatic_captions: { ru: [{}], "en-orig": [{}] } }),
    ).toEqual({ lang: "en-orig", auto: true });
    expect(pickSubtitleLang({ language: "ru", subtitles: { ru: [{}] } })).toEqual({
      lang: "ru",
      auto: false,
    });
    expect(pickSubtitleLang({})).toBeNull();
  });
});

describe("video cuts: render args", () => {
  it("builds a 1080x1920 H.264/AAC faststart render", () => {
    const args = clipRenderArgs({
      input: "in.mp4",
      output: "out.mp4",
      start: 12.5,
      duration: 20,
      hasAudio: true,
    });
    const joined = args.join(" ");
    expect(joined).toContain("-ss 12.50 -t 20.00 -i in.mp4");
    expect(joined).toContain("scale=1080:1920");
    expect(joined).toContain("libx264");
    expect(joined).toContain("yuv420p");
    expect(joined).toContain("+faststart");
    expect(joined).toContain("aac");
    const silent = clipRenderArgs({
      input: "in.mp4",
      output: "out.mp4",
      start: 0,
      duration: 10,
      hasAudio: false,
    }).join(" ");
    expect(silent).toContain("anullsrc");
  });
});
