import { describe, expect, it } from "vitest";
import {
  STARTER_VIDEO_TEMPLATES,
  convertContentFactoryTemplate,
  isContentFactoryTemplate,
  validateVideoTemplate,
} from "@/lib/video-templates/schema";
import { groupWordsIntoCaptions, resolveTemplateTimeline, splitScriptTextChannels, stripStressMarks } from "@/lib/video-templates/timeline";
import kostyaStarter from "@/lib/video-templates/examples/kostya-montazh-01.json";
import walkTalk3d from "@/lib/video-templates/examples/walk-talk-3d-bold-v1.json";
import { VIDEO_TEMPLATE_CATALOG, VIDEO_TEMPLATE_RENDER_CREDITS } from "@/lib/video-templates/catalog";
import { buildPublicCreditsPricingCatalog } from "@/lib/credits-pricing-catalog";

describe("video-templates schema & timeline", () => {
  it("validates canonical starter template kostya-montazh-01", () => {
    const res = validateVideoTemplate(kostyaStarter);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.template_id).toBe("kostya-montazh-01");
    expect(res.template.canvas).toEqual({ w: 1080, h: 1920, fps: 30 });
    expect(res.template.uniquification.strip_metadata).toBe(true);
  });

  it("validates and converts Content-Factory template Walk & Talk 3D Bold v1", () => {
    expect(isContentFactoryTemplate(walkTalk3d)).toBe(true);
    const converted = convertContentFactoryTemplate(walkTalk3d as Record<string, unknown>);
    const res = validateVideoTemplate(walkTalk3d);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.template.template_id).toBe("walk_talk_3d_bold_v1");
    expect(res.template.name).toBe("Walk & Talk 3D Bold");
    expect(res.template.canvas).toEqual({ w: 1080, h: 1920, fps: 30 });
    expect(res.template.captions.font.family).toBe("Montserrat");
    expect(res.template.captions.font.case).toBe("lower");
    expect(res.template.captions.grouping.max_words).toBe(2);
    expect(res.template.scenes.length).toBeGreaterThanOrEqual(4);
    expect(converted.template_id).toBe("walk_talk_3d_bold_v1");
  });

  it("registers all 7 starter templates in STARTER_VIDEO_TEMPLATES", () => {
    const ids = STARTER_VIDEO_TEMPLATES.map((t) => t.template_id);
    expect(ids).toEqual([
      "walk_talk_3d_bold_v1",
      "kostya-montazh-01",
      "walk_talk_3d_bold_v2",
      "when_punchline_v1",
      "in_car_situational_v1",
      "screen_chat_dialogue_v1",
      "comment_hook_reply_v1",
    ]);
    for (const tpl of STARTER_VIDEO_TEMPLATES) {
      const res = validateVideoTemplate(tpl);
      expect(res.ok).toBe(true);
    }
    const v2 = STARTER_VIDEO_TEMPLATES.find((t) => t.template_id === "walk_talk_3d_bold_v2");
    expect(v2?.audio.trimSilences?.enabled).toBe(true);
    expect(v2?.audio.trimSilences?.minSilenceSec).toBe(0.22);
    expect(v2?.audio.backgroundBeat?.enabled).toBe(true);
    expect(v2?.audio.backgroundBeat?.bpm).toBe(120);
  });

  it("rejects invalid template payloads with structured errors", () => {
    const res = validateVideoTemplate({
      template_id: "BAD SLUG!",
      canvas: { w: 100, h: 100, fps: 5 },
      duration: { mode: "follow_voice", min_s: 30, max_s: 10 },
      scenes: [],
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors.length).toBeGreaterThanOrEqual(3);
  });

  it("groups words respecting max_words, max_chars, punctuation and pauses", () => {
    const words = [
      { word: "Запусти", start: 0.0, end: 0.35 },
      { word: "монтаж", start: 0.36, end: 0.72 },
      { word: "быстро.", start: 0.74, end: 1.1 },
      { word: "В", start: 1.2, end: 1.3 },
      { word: "один", start: 1.31, end: 1.6 },
      { word: "клик", start: 2.3, end: 2.7 },
    ];
    const groups = groupWordsIntoCaptions(words, { max_words: 3, max_chars: 18 });
    expect(groups.length).toBe(4);
    expect(groups[0].text).toBe("Запусти монтаж");
    expect(groups[1].text).toBe("быстро.");
    expect(groups[2].text).toBe("В один");
    expect(groups[3].text).toBe("клик");
  });

  it("scales template timeline dynamically to client voice duration", () => {
    const res = validateVideoTemplate(kostyaStarter);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const timeline = resolveTemplateTimeline(res.template, {
      voiceDurationSec: 30,
      words: [
        { word: "Привет", start: 0.1, end: 0.5 },
        { word: "мир", start: 0.6, end: 1.0 },
      ],
      slotValues: { hook_text: "СВОЙ ЗАГОЛОВОК" },
    });
    expect(timeline.durationSec).toBe(30);
    expect(timeline.scenes[0].end).toBeCloseTo(4.8, 1);
    expect(timeline.overlays[0].text).toBe("СВОЙ ЗАГОЛОВОК");
    expect(timeline.captionGroups.length).toBe(1);
  });

  it("separates ttsText with Russian stress marks from clean captionText", () => {
    expect(stripStressMarks("икс-ри\u0301лс и +оки работают")).toBe("икс-рилс и оки работают");
    const split = splitScriptTextChannels({
      scriptText: "икс-ри\u0301лс и +оки",
      ttsText: "икс-ри\u0301лс и +оки",
    });
    expect(split.ttsText).toBe("икс-ри\u0301лс и +оки");
    expect(split.captionText).toBe("икс-рилс и оки");
  });

  it("exposes client-safe Russian template catalog with all 7 templates, no English jargon or em-dashes", () => {
    expect(VIDEO_TEMPLATE_RENDER_CREDITS).toBe(15);
    expect(VIDEO_TEMPLATE_CATALOG.map((t) => t.id)).toEqual([
      "walk_talk_3d_bold_v1",
      "kostya-montazh-01",
      "walk_talk_3d_bold_v2",
      "when_punchline_v1",
      "in_car_situational_v1",
      "screen_chat_dialogue_v1",
      "comment_hook_reply_v1",
    ]);
    const allText = JSON.stringify(VIDEO_TEMPLATE_CATALOG);
    expect(allText).not.toMatch(/hyperframes|whisperx|ffmpeg|pyscenedetect|remotion/i);
    expect(allText).not.toContain("—");

    const ruStrings = VIDEO_TEMPLATE_CATALOG.flatMap((t) => [
      t.title.ru,
      t.badge.ru,
      t.description.ru,
      ...t.slotFields.flatMap((f) => [f.label.ru, f.placeholder.ru, f.defaultValue.ru]),
    ]).join(" | ");
    expect(ruStrings).not.toMatch(/\b(SFX|BPM|Walk|Talk|Punchline|Hook|CTA|Outlier|ER)\b/i);
    expect(VIDEO_TEMPLATE_CATALOG[0]!.title.ru).toBe("Прогулка и 3D-титры");
    expect(VIDEO_TEMPLATE_CATALOG[1]!.title.ru).toBe("Динамичный монтаж");
  });

  it("lists 1-click video template flat credit price in /credits-pricing catalog", () => {
    const pricing = buildPublicCreditsPricingCatalog();
    const videoCat = pricing.categories.find((c) => c.id === "video");
    const item = videoCat?.items.find((i) => i.modelId === "video-template-1click");
    expect(item).toBeDefined();
    expect(item?.creditsPerUnit).toBe(VIDEO_TEMPLATE_RENDER_CREDITS);
    expect(item?.exampleCredits).toBe(VIDEO_TEMPLATE_RENDER_CREDITS);
  });
});
