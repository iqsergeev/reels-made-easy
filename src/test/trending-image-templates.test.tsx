// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { LangProvider } from "@/lib/i18n";
import {
  IMAGE_MOODBOARDS,
  IMAGE_STYLE_PRESETS,
  IMAGE_TEMPLATES,
  IMAGE_TEMPLATE_CATEGORIES,
  TRENDING_IMAGE_TEMPLATES,
} from "@/lib/prompt-templates";
import { isContentModelId } from "@/lib/content-models";

vi.mock("@/lib/content.functions", () => ({
  createGeneration: vi.fn().mockResolvedValue({ ok: true, id: "g-1" }),
}));

vi.mock("@/lib/image-refs.functions", () => ({
  listImageReferences: vi.fn().mockResolvedValue({ ok: true, items: [] }),
}));

vi.mock("@/lib/credits.functions", () => ({
  getMyCredits: vi.fn().mockResolvedValue({ ok: true, credits: { balance: 100 } }),
  getCreditsBalance: vi.fn().mockResolvedValue({ ok: true, balance: 100 }),
}));

import {
  ContentGenerationPanel,
  type IncomingContentPrompt,
} from "@/components/cabinet/ContentGenerationPanel";
import { TrendingImageTemplatesSection } from "@/components/cabinet/TrendingImageTemplatesSection";

afterEach(cleanup);

function Harness() {
  const [incoming, setIncoming] = useState<IncomingContentPrompt | null>(null);
  return (
    <LangProvider initialLang="ru">
      <TrendingImageTemplatesSection
        lang="ru"
        onSelectTemplate={(tpl, styleSuffix) => {
          const base = tpl.prompt.ru;
          setIncoming({
            seq: Date.now() + Math.random(),
            item: {
              model: tpl.model ?? "nano-banana-2",
              prompt: styleSuffix ? `${base}, ${styleSuffix}` : base,
              aspect: tpl.aspect,
              params: {},
            },
            template: {
              id: tpl.id,
              title: tpl.title.ru,
              inputSlots: tpl.inputSlots,
              inputHint: tpl.inputHint?.ru,
            },
          });
        }}
      />
      <ContentGenerationPanel
        groups={["video", "image"]}
        onCreated={vi.fn()}
        onOpenChat={vi.fn()}
        galleryImages={[]}
        incomingPrompt={incoming}
      />
    </LangProvider>
  );
}

describe("Трендовые фотошаблоны и стилевые пресеты", () => {
  it("содержат 19 фотошаблонов, 13 пресетов и 7 мудбордов без сторонних брендов и с локальными webp", () => {
    expect(TRENDING_IMAGE_TEMPLATES).toHaveLength(19);
    expect(IMAGE_STYLE_PRESETS).toHaveLength(13);
    expect(IMAGE_MOODBOARDS).toHaveLength(7);

    const ids = new Set(TRENDING_IMAGE_TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(19);

    for (const tpl of TRENDING_IMAGE_TEMPLATES) {
      expect(IMAGE_TEMPLATES.some((img) => img.id === tpl.id)).toBe(true);
      expect(tpl.model && isContentModelId(tpl.model)).toBe(true);
      expect(tpl.imageUrl).toMatch(/^\/templates\/image\/\d{2}-[a-z0-9-]+\.webp$/);
      expect(existsSync(join(process.cwd(), "public", tpl.imageUrl!.replace(/^\//, "")))).toBe(true);
    }

    const serialized = JSON.stringify({
      TRENDING_IMAGE_TEMPLATES,
      IMAGE_STYLE_PRESETS,
      IMAGE_MOODBOARDS,
    });
    expect(serialized).not.toMatch(/higgsfield|soul|kling|virale|pinterest|runway|midjourney|chatplace|supabase|zernio|vogue/i);
    expect(serialized).not.toContain("—");
  });

  it("TrendingImageTemplatesSection не хардкодит #2E2E2E", () => {
    const src = readFileSync("src/components/cabinet/TrendingImageTemplatesSection.tsx", "utf8");
    expect(src).not.toMatch(/#2e2e2e/i);
  });

  it("фильтрует по категориям, добавляет стилевой пресет и предзаполняет модель, промпт и слот refs", async () => {
    render(<Harness />);

    expect(screen.getByTestId("trending-image-grid").children).toHaveLength(19);

    for (const cat of IMAGE_TEMPLATE_CATEGORIES) {
      fireEvent.click(screen.getByTestId("trending-image-cat-" + cat.id));
      const expected = TRENDING_IMAGE_TEMPLATES.filter((t) => t.imageCategory === cat.id).length;
      expect(screen.getByTestId("trending-image-grid").children).toHaveLength(expected);
    }
    fireEvent.click(screen.getByTestId("trending-image-cat-all"));
    expect(screen.getByTestId("trending-image-grid").children).toHaveLength(19);

    // Открываем стилевые пресеты и выбираем Y2K Постеры
    fireEvent.click(screen.getByTestId("trending-image-presets-toggle"));
    fireEvent.click(screen.getByTestId("image-style-preset-y2k-posters"));

    // Кликаем по шаблону с референс-слотом
    const tpl = TRENDING_IMAGE_TEMPLATES.find((t) => t.id === "chrome-helmet-portrait")!;
    fireEvent.click(screen.getByTestId("trending-image-use-chrome-helmet-portrait"));

    await waitFor(() => {
      expect(screen.getByTestId("content-template-chip")).toHaveAttribute("data-template-id", "chrome-helmet-portrait");
    });
    expect(screen.getByTestId("content-slot-refs")).toHaveAttribute("data-template-expected", "true");
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(textarea.value).toContain(tpl.prompt.ru);
    expect(textarea.value).toContain(IMAGE_STYLE_PRESETS[0]!.modifier.ru);
  });
});
