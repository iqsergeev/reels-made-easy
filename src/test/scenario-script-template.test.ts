import { describe, expect, it } from "vitest";
import {
  buildFallbackScenarioScript,
  buildScenarioScriptPrompt,
  normalizeScenarioDashes,
  parseScenarioScriptJson,
  SCENARIO_CAPTION_MAX,
  SCENARIO_CAPTION_MIN,
  SCENARIO_ON_SCREEN_MAX,
  SCENARIO_ON_SCREEN_MIN,
  validateScenarioScript,
} from "@/lib/scenario-script-template";

describe("scenario-script-template (40-video format)", () => {
  it("all 3 fallback variations pass strict validation (200-300 onScreen, 1400-1950 caption, 5 acts, no hashtags, short dash)", () => {
    for (const seed of [0, 1, 2]) {
      const pkg = buildFallbackScenarioScript({
        topic: "продюсирование",
        author: { niche: "маркетинг", toneOfVoice: "дерзко, на ты" },
        variationSeed: seed,
      });
      const res = validateScenarioScript(pkg);
      expect(res.errors, `seed ${seed} failed: ${res.errors.join(", ")}`).toEqual([]);
      expect(res.ok).toBe(true);
      expect(res.stats.onScreenChars).toBeGreaterThanOrEqual(SCENARIO_ON_SCREEN_MIN);
      expect(res.stats.onScreenChars).toBeLessThanOrEqual(SCENARIO_ON_SCREEN_MAX);
      expect(res.stats.captionChars).toBeGreaterThanOrEqual(SCENARIO_CAPTION_MIN);
      expect(res.stats.captionChars).toBeLessThanOrEqual(SCENARIO_CAPTION_MAX);
      expect(res.stats.actsCount).toBe(5);
    }
  });

  it("rejects em-dash, hashtags, missing cliffhanger, and missing acts", () => {
    const bad = validateScenarioScript({
      onScreen: "Короткий текст — без обрыва #рилс",
      caption: "Обычный заголовок\n1️⃣ Только один акт — и #хештег",
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors).toContain("on_screen_too_short");
    expect(bad.errors).toContain("on_screen_no_cliffhanger");
    expect(bad.errors).toContain("on_screen_em_dash");
    expect(bad.errors).toContain("on_screen_hashtag");
    expect(bad.errors).toContain("caption_too_short");
    expect(bad.errors).toContain("caption_missing_caps_title");
    expect(bad.errors).toContain("caption_missing_acts");
    expect(bad.errors).toContain("caption_missing_caps_moral");
    expect(bad.errors).toContain("caption_missing_question");
    expect(bad.errors).toContain("caption_has_hashtags");
    expect(bad.errors).toContain("caption_em_dash");
  });

  it("injects account memory (tone of voice and niche) into prompt", () => {
    const { instructions, input } = buildScenarioScriptPrompt({
      topic: "переговоры",
      author: {
        niche: "недвижимость",
        subtype: "коммерческая",
        toneOfVoice: "спокойно и иронично",
        memoryFacts: "10 лет на рынке Москвы",
      },
    });
    expect(instructions).toContain("200-300 знаков");
    expect(instructions).toContain("1400-1950 знаков");
    expect(input).toContain("недвижимость / коммерческая");
    expect(input).toContain("спокойно и иронично");
    expect(input).toContain("10 лет на рынке Москвы");
  });

  it("parses JSON wrapped in markdown fences and normalizes em-dashes", () => {
    const raw = "```json\n{\"hook\":\"Тест — хук\",\"onScreen\":\"Текст — обрыв...\",\"caption\":\"Описание — здесь\"}\n```";
    const parsed = parseScenarioScriptJson(raw);
    expect(parsed).toEqual({
      hook: "Тест - хук",
      onScreen: "Текст - обрыв...",
      caption: "Описание - здесь",
    });
    expect(normalizeScenarioDashes("a — b – c")).toBe("a - b - c");
  });
});
