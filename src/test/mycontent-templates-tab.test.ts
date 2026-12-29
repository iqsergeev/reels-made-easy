import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Мой контент: вкладка «Шаблоны»", () => {
  const tabs = readFileSync("src/components/cabinet/MyContentTabs.tsx", "utf8");
  const mc = readFileSync("src/components/cabinet/MyContent.tsx", "utf8");
  it("рендерит витрину сообщества, бейдж модерации и ремикс в строку ввода без VideoStudio", () => {
    expect(tabs).toContain('data-testid="content-tab-templates"');
    expect(tabs).toContain('data-testid="content-tab-templates-pending"');
    expect(mc).toContain("<CommunityTemplatesSection");
    expect(mc).toContain("onPendingChange={setTemplatesPending}");
    expect(mc).not.toContain("<VideoStudio");
    expect(mc).toContain("onRemixCommunity=");
    expect(mc).toContain("remix: { id: tpl.id, title: tpl.title }");
    for (const f of [tabs, mc]) {
      expect(f).not.toContain("—");
      expect(f).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
      expect(f).not.toMatch(/\b(bg|text|border)-(green|emerald|purple|violet|yellow|amber)-/);
    }
  });
  it("не перекрывает кнопки шаблонов панелью генерации", () => {
    expect(mc).toContain("hidden={showOverlays || ((showTemplates || showAvatars) && !templatesPanelOpen)}");
    expect(mc.match(/openTemplatesPanel\(\{/g)?.length).toBe(3);
  });
});
