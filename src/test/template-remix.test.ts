import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NICHE_SHOWCASE_TEMPLATES } from "@/lib/video-templates/niche-showcase";
import { buildNicheSpec, planAssembly } from "@/lib/video-templates/niche-spec";
import { VIDEO_TEMPLATE_CATALOG } from "@/lib/video-templates/catalog";
import { mergeCatalogWithDynamicTemplates } from "@/lib/video-templates/dynamic";
import { TEMPLATE_PREVIEWS, hasOwnShowcasePreview } from "@/lib/video-templates/previews";
import {
  cleanGeneratedScript,
  descriptionScriptInstructions,
  fallbackScriptFromDescription,
} from "@/lib/video-templates/remix";

describe("template remix", () => {
  it("has 10 real estate templates and a valid spec for each niche template", () => {
    expect(NICHE_SHOWCASE_TEMPLATES.filter((t) => t.niche === "real_estate").length).toBe(10);
    for (const t of NICHE_SHOWCASE_TEMPLATES) expect(buildNicheSpec(t).template_id).toBe(t.id);
  });

  it("gives every showcase template its own preview", () => {
    const all = mergeCatalogWithDynamicTemplates(VIDEO_TEMPLATE_CATALOG, []);
    const urls = all.map((t) => t.previewVideoUrl);
    expect(new Set(urls).size).toBe(all.length);
    const pub = join(__dirname, "..", "..", "public");
    for (const t of all) {
      const m = TEMPLATE_PREVIEWS[t.slug];
      expect(m).toBeTruthy();
      if (m!.kind === "sample") {
        expect(m!.sec).toBeGreaterThanOrEqual(15);
        expect(m!.sec).toBeLessThanOrEqual(30);
      }
      expect(existsSync(join(pub, t.previewVideoUrl!))).toBe(true);
      expect(existsSync(join(pub, t.posterUrl!))).toBe(true);
    }
    expect(hasOwnShowcasePreview({ preview_video_url: "/templates/niche/x.mp4" })).toBe(false);
    expect(hasOwnShowcasePreview({ preview_video_url: "https://cdn.example.com/a.mp4" })).toBe(
      true,
    );
  });

  it("plans before/after, floor plan and presenter scenes", () => {
    const s = planAssembly({
      format: "hybrid",
      photos: ["a", "b"],
      after: ["a2"],
      floorplan: "p",
      presenter: "v",
    });
    expect(s.map((x) => x.kind)).toEqual(["video", "morph", "plan", "image", "video"]);
    expect(s[1]!.after_url).toBe("a2");
  });

  it("builds a fallback script from a description", () => {
    const out = fallbackScriptFromDescription("Дом 180 м2. Участок 10 соток.");
    expect(out).toContain("Дом 180 м2.");
    expect(out).not.toContain("\u2014");
  });

  it("strips list markers from a generated script", () => {
    expect(cleanGeneratedScript("- Загородный дом 180 метров.")).toBe("Загородный дом 180 метров.");
    expect(cleanGeneratedScript("• Дом 180 м2.\n- Участок 10 соток.")).toBe(
      "Дом 180 м2. Участок 10 соток.",
    );
    expect(cleanGeneratedScript("1. Дом у леса.")).toBe("Дом у леса.");
    expect(cleanGeneratedScript("180 метров - это много.")).toBe("180 метров - это много.");
    expect(fallbackScriptFromDescription("- Дом 180 м2.")).toMatch(/^Дом 180 м2\./);
  });

  it("forbids adding properties missing from the description", () => {
    expect(descriptionScriptInstructions("Дом", "ru")).toContain("Не добавляй свойств");
    expect(descriptionScriptInstructions("House", "en")).toContain("Do not add any properties");
  });
});
