import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ASSEMBLY_FORMAT_META,
  NICHE_SHOWCASE_TEMPLATES,
  TEMPLATE_ASSEMBLY_FORMATS,
  TEMPLATE_NICHES,
  TEMPLATE_NICHE_TABS,
  normalizeAssemblyFormat,
  normalizeTemplateNiche,
} from "@/lib/video-templates/niche-showcase";
import { mergeCatalogWithDynamicTemplates } from "@/lib/video-templates/dynamic";
import { VIDEO_TEMPLATE_CATALOG } from "@/lib/video-templates/catalog";
import { enqueueTemplateInput } from "@/lib/video-templates/queue.server";

describe("niche video templates showcase", () => {
  it("provides at least 12 templates across all 4 niches (3-4 per niche) and all 3 assembly formats", () => {
    expect(NICHE_SHOWCASE_TEMPLATES.length).toBeGreaterThanOrEqual(12);
    expect(TEMPLATE_NICHE_TABS.map((t) => t.id)).toEqual([
      "all",
      "real_estate",
      "business_marketing",
      "beauty",
      "content",
    ]);

    for (const niche of TEMPLATE_NICHES) {
      const inNiche = NICHE_SHOWCASE_TEMPLATES.filter((t) => t.niche === niche);
      expect(inNiche.length).toBeGreaterThanOrEqual(3);
      for (const fmt of TEMPLATE_ASSEMBLY_FORMATS) {
        expect(inNiche.some((t) => t.assemblyFormat === fmt)).toBe(true);
      }
    }
  });

  it("has real vertical MP4 preview and WebP poster files on disk for every niche template", () => {
    const pubDir = join(__dirname, "..", "..", "public");
    for (const tpl of NICHE_SHOWCASE_TEMPLATES) {
      expect(tpl.previewVideoUrl.startsWith("/templates/niche/")).toBe(true);
      expect(tpl.posterUrl.startsWith("/templates/niche/")).toBe(true);
      expect(existsSync(join(pubDir, tpl.previewVideoUrl))).toBe(true);
      expect(existsSync(join(pubDir, tpl.posterUrl))).toBe(true);
    }
  });

  it("filters templates strictly by selected niche", () => {
    const merged = mergeCatalogWithDynamicTemplates(VIDEO_TEMPLATE_CATALOG, []);
    for (const niche of TEMPLATE_NICHES) {
      const filtered = merged.filter((t) => t.niche === niche);
      expect(filtered.length).toBeGreaterThanOrEqual(3);
      expect(filtered.every((t) => t.niche === niche)).toBe(true);
    }
    expect(normalizeTemplateNiche("real_estate")).toBe("real_estate");
    expect(normalizeTemplateNiche(undefined, "business")).toBe("business_marketing");
    expect(normalizeAssemblyFormat("hybrid")).toBe("hybrid");
    expect(normalizeAssemblyFormat(undefined, "photo_to_video_montage")).toBe("object_scenes");
  });

  it("validates enqueueTemplateInput for avatar_voice, object_scenes, and hybrid formats", () => {
    expect(
      enqueueTemplateInput.safeParse({
        template_id: "re-broker-personal-blog",
        assembly_format: "avatar_voice",
        avatar_id: "av_123",
        voice_id: "voice_123",
        script_text: "Цены в районе выросли на 14 процентов.",
      }).success,
    ).toBe(true);

    expect(
      enqueueTemplateInput.safeParse({
        template_id: "re-unfinished-to-interior",
        assembly_format: "object_scenes",
        source_photo_path: "user-1/video-templates/raw.jpg",
        floorplan_photo_path: "user-1/video-templates/plan.png",
        interior_transform: true,
        voice_id: "voice_123",
        script_text: "Светлая квартира 64 квадратных метра.",
      }).success,
    ).toBe(true);

    expect(
      enqueueTemplateInput.safeParse({
        template_id: "re-broker-hybrid-listing",
        assembly_format: "hybrid",
        avatar_id: "av_123",
        voice_id: "voice_123",
        source_photo_path: "user-1/video-templates/flat.jpg",
        script_text: "Покажу лучший лот недели.",
      }).success,
    ).toBe(true);
  });

  it("removes confusing 1-click copy and enforces Russian UI & monochrome rules", () => {
    const compPath = join(__dirname, "..", "components", "cabinet", "OneClickVideoTemplatesSection.tsx");
    const showcasePath = join(__dirname, "..", "lib", "video-templates", "niche-showcase.ts");
    const comp = readFileSync(compPath, "utf8");
    const showcase = readFileSync(showcasePath, "utf8");

    expect(comp).not.toMatch(/Монтаж в 1 клик|Видео-шаблоны в 1 клик|монтаж в один клик/i);
    expect(comp).toContain("Витрина видео-шаблонов по нишам");
    expect(comp).toContain("Что нужно загрузить");

    for (const fmt of TEMPLATE_ASSEMBLY_FORMATS) {
      expect(ASSEMBLY_FORMAT_META[fmt].badge.ru.length).toBeGreaterThan(3);
    }

    for (const src of [comp, showcase]) {
      expect(src).not.toContain("—");
      expect(src).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
      expect(src).not.toMatch(/\b(bg|text|border)-(green|emerald|purple|violet|yellow|amber)-/);
      expect(src).not.toMatch(/HeyGen|ElevenLabs|Muse Video|Muse Image|Kie|FFmpeg|RUAccent|Zernio/i);
      expect(src).not.toMatch(/тариф|Цех|Контент-завод/i);
    }

    for (const tpl of NICHE_SHOWCASE_TEMPLATES) {
      const ruAll = `${tpl.title.ru} ${tpl.description.ru} ${tpl.requiredInputs.ru}`;
      expect(ruAll).not.toMatch(/\b(MLM|Outlier|ER|Hook|Preset|Prompt|Mode|Remix|Draft|Publish|SFX|BPM)\b/i);
      expect(ruAll).not.toContain("—");
    }
  });
});
