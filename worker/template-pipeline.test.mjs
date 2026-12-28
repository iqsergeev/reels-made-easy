import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  resolveTemplateTimeline,
  validateTemplate,
} from "./template-schema.mjs";
import {
  distributeWordsAcrossSegments,
  mergeAlignedWordsWithScript,
  tokenizeScript,
} from "./template-align.mjs";
import { buildHyperframesHtml } from "./template-hyperframes.mjs";
import { buildUniquificationParams } from "./template-render.mjs";

const kostyaRaw = JSON.parse(
  readFileSync(resolve("src/lib/video-templates/examples/kostya-montazh-01.json"), "utf8"),
);
const walkTalkRaw = JSON.parse(
  readFileSync(resolve("src/lib/video-templates/examples/walk-talk-3d-bold-v1.json"), "utf8"),
);

describe("worker 1-click template modules", () => {
  it("validates both canonical and Content-Factory JSON templates in worker runtime", () => {
    const a = validateTemplate(kostyaRaw);
    const b = validateTemplate(walkTalkRaw);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(b.template.template_id).toBe("walk_talk_3d_bold_v1");
    expect(b.template.captions.font.family).toBe("Montserrat");
  });

  it("preserves approved client script words during alignment and normalizes em-dashes", () => {
    const tokens = tokenizeScript("Это — твой   ролик в один клик!");
    expect(tokens).toEqual(["Это", "-", "твой", "ролик", "в", "один", "клик!"]);

    const aligned = distributeWordsAcrossSegments(tokens, [
      { start: 0.1, end: 1.2 },
      { start: 1.6, end: 2.8 },
    ]);
    expect(aligned.length).toBe(tokens.length);
    expect(aligned.map((w) => w.word)).toEqual(tokens);
    for (let i = 1; i < aligned.length; i += 1) {
      expect(aligned[i].start).toBeGreaterThanOrEqual(aligned[i - 1].start);
    }

    const merged = mergeAlignedWordsWithScript(
      ["Раз", "Два", "Три"],
      [
        { word: "ошибка", start: 0.2, end: 0.5 },
        { word: "asr", start: 0.6, end: 1.0 },
        { word: "текста", start: 1.1, end: 1.5 },
      ],
      2.0,
    );
    expect(merged.map((w) => w.word)).toEqual(["Раз", "Два", "Три"]);
    expect(merged[0].start).toBe(0.2);
    expect(merged[2].end).toBe(1.5);
  });

  it("generates self-contained offline HyperFrames HTML with deterministic timeline", () => {
    const { template } = validateTemplate(kostyaRaw);
    const timeline = resolveTemplateTimeline(template, {
      voiceDurationSec: 4.0,
      words: [
        { word: "Свой", start: 0.1, end: 0.5 },
        { word: "ролик", start: 0.55, end: 1.0 },
      ],
      slotValues: { hook_text: "ТЕСТОВЫЙ ТИТР" },
    });
    const html = buildHyperframesHtml({ template, timeline, captionY: 1300 });
    expect(html).toContain('data-composition-id="main"');
    expect(html).toContain('data-width="1080"');
    expect(html).toContain('data-height="1920"');
    expect(html).toContain("ТЕСТОВЫЙ ТИТР");
    expect(html).toContain('window.__timelines["main"]');
    expect(html).not.toContain("https://cdn.");
  });

  it("produces distinct uniquification micro-variations for different renders", () => {
    const { template } = validateTemplate(kostyaRaw);
    const u1 = buildUniquificationParams(template.uniquification, 101);
    const u2 = buildUniquificationParams(template.uniquification, 202);
    expect(u1.enabled).toBe(true);
    expect(u1.stripMetadata).toBe(true);
    expect(u1.brightness !== u2.brightness || u1.contrast !== u2.contrast || u1.audioTempo !== u2.audioTempo).toBe(true);
  });
});

import {
  buildBackgroundBeatFilter,
  buildMultiSceneVideoPlan,
  buildSfxFilterExpression,
  classifySfxKind,
  computeKeepSegments,
  mapTransitionToXfade,
  parseSilencedetectOutput,
  remapTimeAfterTrim,
} from "./template-render.mjs";

const packTemplateFiles = [
  "walk_talk_3d_bold_v2.json",
  "when_punchline_v1.json",
  "in_car_situational_v1.json",
  "screen_chat_dialogue_v1.json",
  "comment_hook_reply_v1.json",
];

describe("worker 5-template pack & upgraded render features", () => {
  it("validates all 5 new JSON templates in worker runtime and resolves scaled SFX", () => {
    for (const file of packTemplateFiles) {
      const raw = JSON.parse(readFileSync(resolve("src/lib/video-templates/examples", file), "utf8"));
      const res = validateTemplate(raw);
      expect(res.ok, `${file} failed: ${JSON.stringify(res)}`).toBe(true);
      const tl = resolveTemplateTimeline(res.template, {
        voiceDurationSec: 12,
        words: [{ word: "Тест", start: 0.1, end: 0.6 }],
      });
      expect(tl.scenes.length).toBeGreaterThanOrEqual(2);
      expect(tl.sfx.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("parses silencedetect output, builds keep segments and remaps timestamps", () => {
    const stderr = [
      "[silencedetect @ 0x1] silence_start: 1.500",
      "[silencedetect @ 0x1] silence_end: 2.300 | silence_duration: 0.800",
      "[silencedetect @ 0x1] silence_start: 4.000",
      "[silencedetect @ 0x1] silence_end: 4.600 | silence_duration: 0.600",
    ].join("\n");
    const silences = parseSilencedetectOutput(stderr, 6.0);
    expect(silences).toEqual([
      { start: 1.5, end: 2.3 },
      { start: 4.0, end: 4.6 },
    ]);
    const keep = computeKeepSegments(6.0, silences, { padSec: 0.04 });
    expect(keep.length).toBe(3);
    expect(keep[0]).toEqual({ start: 0, end: 1.54 });
    expect(keep[1]).toEqual({ start: 2.26, end: 4.04 });
    expect(keep[2]).toEqual({ start: 4.56, end: 6.0 });
    expect(remapTimeAfterTrim(1.0, keep)).toBe(1.0);
    expect(remapTimeAfterTrim(2.5, keep)).toBeCloseTo(1.78, 2);
  });

  it("builds multi-scene video plan with per-scene zoom, source switching and xfade transitions", () => {
    const plan = buildMultiSceneVideoPlan({
      scenes: [
        { id: "s1", start: 0, end: 3, source: "avatar_video", punch_in: 1.0, pan_x: 0, pan_y: 0, transition_out: "flash", transition_frames: 6 },
        { id: "s2", start: 3, end: 6, source: "punchline_video", punch_in: 1.3, pan_x: 0.05, pan_y: -0.05, transition_out: "blur_flash", transition_frames: 8 },
        { id: "s3", start: 6, end: 9, source: "missing_clip", punch_in: 1.15, pan_x: 0, pan_y: 0, transition_out: "hard_cut", transition_frames: 0 },
      ],
      avatarVideoPath: "/tmp/avatar.mp4",
      sceneSources: { punchline_video: "/tmp/punch.mp4" },
      sourceDurations: { "/tmp/avatar.mp4": 10, "/tmp/punch.mp4": 5 },
      w: 1080,
      h: 1920,
      fps: 30,
      durationSec: 9,
      uniq: { enabled: true, brightness: 0.005, contrast: 1.01, saturation: 1.01, noiseStrength: 1 },
    });
    expect(plan.sceneCount).toBe(3);
    expect(plan.videoInputs.length).toBe(3);
    expect(plan.videoInputs[1].path).toBe("/tmp/punch.mp4");
    expect(plan.videoInputs[2].path).toBe("/tmp/avatar.mp4"); // fallback
    expect(plan.transitionsUsed).toEqual(["fadewhite", "hblur"]);
    const joined = plan.filterParts.join(";");
    expect(joined).toContain("scale=1404:2496"); // 1.3x zoom on scene 2
    expect(joined).toContain("xfade=transition=fadewhite");
    expect(joined).toContain("xfade=transition=hblur");
  });

  it("maps transitions, classifies SFX and synthesizes 120 BPM beat filter", () => {
    expect(mapTransitionToXfade("flash")).toBe("fadewhite");
    expect(mapTransitionToXfade("blur_flash")).toBe("hblur");
    expect(mapTransitionToXfade("dissolve")).toBe("dissolve");
    expect(mapTransitionToXfade("wipe")).toBe("wipeleft");
    expect(mapTransitionToXfade("hard_cut")).toBeNull();

    expect(classifySfxKind("whoosh_punchline")).toBe("whoosh");
    expect(classifySfxKind("pop_icon_house")).toBe("pop");
    expect(classifySfxKind("cut_hit_reaction")).toBe("hit");
    expect(classifySfxKind("ding_alert")).toBe("ding");
    expect(buildSfxFilterExpression("whoosh")).toContain("anoisesrc");
    expect(buildSfxFilterExpression("pop")).toContain("aevalsrc");

    const beat = buildBackgroundBeatFilter({ bpm: 120, gainDb: -21, durationSec: 10 });
    expect(beat).toContain("aevalsrc=");
    expect(beat).toContain("0.5"); // 60 / 120 BPM = 0.5s beat period
    expect(beat).toContain("volume=-21dB");
  });
});
