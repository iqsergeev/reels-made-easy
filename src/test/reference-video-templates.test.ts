import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VIDEO_TEMPLATE_CATALOG } from "@/lib/video-templates/catalog";
import { NICHE_SHOWCASE_TEMPLATES } from "@/lib/video-templates/niche-showcase";
import {
  VisualBlueprintSchema,
  buildPhotoToVideoPrompt,
  compileBlueprintToSpec,
  mergeCatalogWithDynamicTemplates,
  sanitizeTemplateCopy,
  slugifyTemplateTitle,
  validateDynamicSpecJson,
  type DynamicVideoTemplate,
} from "@/lib/video-templates/dynamic";
import {
  AnalyzeReferenceInputSchema,
  parseAnalyzerResponseJson,
} from "@/lib/video-templates/analyzer.server";

describe("reference video templates - dynamic compiler & parser", () => {
  const sampleBlueprint = VisualBlueprintSchema.parse({
    aspect: "9:16",
    fps: 30,
    duration_sec: 12,
    location: "Night city street with warm neon reflections",
    atmosphere: "High contrast cinematic urban mood",
    palette_hex: ["#101014", "#F5F5F5", "#FFE14D"],
    color_grade: "Deep blacks, crisp highlights, natural skin tone",
    lighting: { key_direction: "front_left", quality: "soft", practicals: ["streetlamp"] },
    typography: {
      style: "word_pop",
      font_family: "Noto Sans",
      weight: 800,
      size_px: 84,
      case: "upper",
      base_hex: "#FFFFFF",
      active_hex: "#FFE14D",
      stroke_hex: "#000000",
      stroke_px: 6,
      anchor: "below_chin",
      y_pct: 68,
    },
    scenes: [
      {
        id: "scene_1",
        start_sec: 0,
        end_sec: 4,
        shot_scale: "mcu",
        angle: "eye",
        focal_mm: 35,
        camera_move: "punch_in",
        punch_in: 1.08,
        pan_x: 0,
        pan_y: 0,
        transition_out: "flash",
        transition_frames: 6,
        subject_action: "Confident gaze into lens",
        lighting_note: "Soft side key light",
      },
      {
        id: "scene_2",
        start_sec: 4,
        end_sec: 12,
        shot_scale: "cu",
        angle: "eye",
        focal_mm: 50,
        camera_move: "static",
        punch_in: 1.03,
        pan_x: 0,
        pan_y: 0,
        transition_out: "hard_cut",
        transition_frames: 0,
        subject_action: "Expressive delivery",
        lighting_note: "Rim light separation",
      },
    ],
    audio_rhythm: { trim_pauses: true, music_gain_db: -22, has_hit_accents: true },
  });

  it("compiles a VisualBlueprint into a valid VideoTemplate spec_json", () => {
    const spec = compileBlueprintToSpec(sampleBlueprint, {
      templateId: "night-city-v1",
      name: "Ночной город — стиль",
      description: "Точный повтор кадра — 9:16",
      category: "viral",
    });

    const validation = validateDynamicSpecJson(spec);
    expect(validation.ok).toBe(true);
    expect(spec.canvas).toEqual({ w: 1080, h: 1920, fps: 30 });
    expect(spec.scenes).toHaveLength(2);
    expect(spec.scenes[0]!.transition_out?.type).toBe("flash");
    expect(spec.name).not.toContain("—");
    expect(spec.audio.sfx.length).toBe(1);
  });

  it("parses analyzer JSON wrapped in markdown fences and sanitizes dashes", () => {
    const raw = `\`\`\`json
{
  "title_ru": "Ночной город — кино",
  "title_en": "Night City Cinema",
  "description_ru": "Повтор света — точная копия",
  "description_en": "Exact light reproduction",
  "category": "viral",
  "mode": "photo_to_video_montage",
  "credits_cost": 25,
  "ai_prompt_template": "Exact 9:16 night city framing with {{hook_text}}",
  "input_schema_json": [
    {
      "key": "hook_text",
      "type": "text",
      "label_ru": "Заголовок",
      "label_en": "Headline",
      "placeholder_ru": "Введи фразу",
      "placeholder_en": "Enter phrase",
      "default_ru": "",
      "default_en": "",
      "required": false,
      "max_length": 120
    }
  ],
  "visual_blueprint": ${JSON.stringify(sampleBlueprint)}
}
\`\`\``;

    const input = AnalyzeReferenceInputSchema.parse({
      metadata: { duration_sec: 12, width: 1080, height: 1920, fps: 30 },
      preferred_mode: "auto",
    });

    const draft = parseAnalyzerResponseJson(raw, input);
    expect(draft.title_ru).toBe("Ночной город - кино");
    expect(draft.description_ru).toBe("Повтор света - точная копия");
    expect(draft.mode).toBe("photo_to_video_montage");
    expect(draft.credits_cost).toBe(25);
    expect(validateDynamicSpecJson(draft.spec_json).ok).toBe(true);
  });

  it("builds a 1-to-1 photo-to-video prompt with identity lock and no-text directive", () => {
    const prompt = buildPhotoToVideoPrompt(
      {
        title_ru: "Ночной город",
        title_en: "Night City",
        ai_prompt_template: "Urban night reel for {{hook_text}}",
        visual_blueprint_json: sampleBlueprint,
      },
      { slotValues: { hook_text: "Новый запуск" }, scriptText: "Привет" },
    );

    expect(prompt).toContain("Urban night reel for Новый запуск");
    expect(prompt).toContain("1-to-1");
    expect(prompt).toContain("Preserve the exact face, identity");
    expect(prompt).toContain("NO burned-in subtitles");
    expect(prompt).toContain("Night city street");
  });

  it("merges built-in catalog (7 templates) with dynamic DB templates without losing built-ins", () => {
    const spec = compileBlueprintToSpec(sampleBlueprint, {
      templateId: "dyn-city-1",
      name: "Ночной город",
    });
    const dynamicRow: DynamicVideoTemplate = {
      id: "00000000-0000-0000-0000-000000000001",
      slug: "dyn-city-1",
      scope: "global",
      owner_user_id: null,
      title_ru: "Ночной город",
      title_en: "Night City",
      description_ru: "Кино-ролик по фото",
      description_en: "Cinema photo reel",
      category: "viral",
      mode: "photo_to_video_montage",
      preview_url: null,
      source_video_url: null,
      reference_keyframes_json: [],
      visual_blueprint_json: sampleBlueprint,
      spec_json: spec,
      input_schema_json: [],
      ai_prompt_template: "Night city",
      credits_cost: 25,
      is_published: true,
      created_by: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const merged = mergeCatalogWithDynamicTemplates(VIDEO_TEMPLATE_CATALOG, [dynamicRow]);
    expect(merged.length).toBe(NICHE_SHOWCASE_TEMPLATES.length + VIDEO_TEMPLATE_CATALOG.length + 1);
    const dynEntry = merged.find((m) => m.slug === "dyn-city-1");
    expect(dynEntry).toBeDefined();
    expect(dynEntry!.badge.ru).toBe("Сцены по фото");
    expect(merged.filter((m) => m.source === "builtin").length).toBe(
      NICHE_SHOWCASE_TEMPLATES.length + VIDEO_TEMPLATE_CATALOG.length,
    );
  });

  it("slugifies Cyrillic titles and sanitizes dashes", () => {
    expect(slugifyTemplateTitle("Кино-ролик в машине!", "ab12")).toBe("kino-rolik-v-mashine-ab12");
    expect(sanitizeTemplateCopy("Текст — без длинных – тире")).toBe("Текст - без длинных - тире");
  });

  it("enforces xReels UI copy, monochrome contrast, and no third-party leaks in new components", () => {
    const files = [
      join(__dirname, "..", "components", "cabinet", "OneClickVideoTemplatesSection.tsx"),
      join(__dirname, "..", "components", "cabinet", "ReferenceTemplateBuilderModal.tsx"),
    ];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      expect(content).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
      expect(content).not.toContain("—");
      expect(content).not.toMatch(/тариф|Цех|Контент-завод/i);
      expect(content).not.toMatch(/Kie|fal.ai|Kling|Gemini|Grok|Astra|FFmpeg|RUAccent|HyperFrames|WhisperX/i);
    }
  });
});
