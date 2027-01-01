import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Мой контент: вкладка «Шаблоны»", () => {
  const tabs = readFileSync("src/components/cabinet/MyContentTabs.tsx", "utf8");
  const mc = readFileSync("src/components/cabinet/MyContent.tsx", "utf8");
  it("показывает только шаблоны по нишам и сохраняет отдельные вкладки контента", () => {
    expect(tabs).toContain('data-testid="content-tab-templates"');
    const start = mc.indexOf('data-testid="my-content-templates"');
    expect(start).toBeGreaterThan(-1);
    const templates = mc.slice(start, mc.indexOf("</div>", start));
    expect(templates).toContain("<OneClickVideoTemplatesSection");
    for (const name of [
      "TrendingVideoTemplatesSection",
      "TrendingImageTemplatesSection",
      "CommunityTemplatesSection",
    ]) {
      expect(mc).not.toContain("<" + name);
    }
    expect(mc).not.toContain("templatesPending");
    expect(mc).not.toContain("<VideoStudio");
    for (const section of [
      "<MyAvatars",
      "<OverlayLibrary",
      "<LibraryGrid",
      "<ContentGenerationPanel",
    ]) {
      expect(mc).toContain(section);
    }
    for (const f of [tabs, mc]) {
      expect(f).not.toContain("—");
      expect(f).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
      expect(f).not.toMatch(/\b(bg|text|border)-(green|emerald|purple|violet|yellow|amber)-/);
    }
  });
  it("не перекрывает кнопки шаблонов панелью генерации", () => {
    expect(mc).toContain("hidden={showOverlays || ((showTemplates || showAvatars) && !templatesPanelOpen)}");
    expect(mc).not.toContain("openTemplatesPanel");
    expect(mc).toContain("setIncomingAvatar({ seq: Date.now() + Math.random(), avatar, target });");
  });
});
