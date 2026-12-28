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
