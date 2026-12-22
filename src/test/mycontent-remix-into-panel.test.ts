import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Ремикс шаблона подставляется в ContentGenerationPanel", () => {
  const mc = readFileSync("src/components/cabinet/MyContent.tsx", "utf8");
  const panel = readFileSync("src/components/cabinet/ContentGenerationPanel.tsx", "utf8");
  it("MyContent не открывает VideoStudio и передаёт промпт, модель, настройки и id шаблона", () => {
    expect(mc).not.toContain("VideoStudio");
    expect(mc).not.toContain("my-content-remix-studio");
    expect(mc).toContain("model: tpl.model");
    expect(mc).toContain("prompt: tpl.prompt");
    expect(mc).toContain("aspect: tpl.aspectRatio");
    expect(mc).toContain("duration: tpl.durationSec");
    expect(mc).toContain("incomingPrompt={incomingPrompt}");
  });
  it("панель показывает плашку ремикса и шлёт sourceTemplateId только по клику", () => {
    expect(panel).toContain('data-testid="content-remix-chip"');
    expect(panel).toContain("Ремикс: {remix.title}");
    expect(panel).toContain("sourceTemplateId: remix.id");
    expect(panel).toContain("setRemix(incomingPrompt.remix ?? null)");
    expect(panel).not.toContain("—");
    expect(panel).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
  });
});
