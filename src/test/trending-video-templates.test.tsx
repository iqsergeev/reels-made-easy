import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { CONTENT_MODELS, contentModel } from "@/lib/content-models";
import { COMMUNITY_VIDEO_PROMPTS, TRENDING_VIDEO_TEMPLATES, VIDEO_TEMPLATES, VIDEO_TEMPLATE_CATEGORIES } from "@/lib/prompt-templates";

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: async () => ({ ok: true, items: [] }),
  createGeneration: async () => ({ ok: false, error: "later" }),
  setGeneratedHidden: async () => ({ ok: true }),
}));
vi.mock("@/lib/image-refs.functions", () => ({
  listImageReferences: async () => ({ ok: true, items: [] }),
}));
vi.mock("@/lib/content-prompt.functions", () => ({
  writeContentPrompt: async () => ({ ok: false }),
}));
vi.mock("@/lib/chat-attachments", () => ({
  uploadChatAttachment: async () => ({ path: "u/x.png" }),
  storageRef: (p: string) => "storage://" + p,
  resolveAttachmentUrl: async () => null,
}));
vi.mock("@/lib/audio-upload-client", () => ({
  uploadAudioAttachment: async () => ({ ok: false }),
}));

import { TrendingVideoTemplatesSection } from "@/components/cabinet/TrendingVideoTemplatesSection";
import { ContentGenerationPanel, type IncomingContentPrompt } from "@/components/cabinet/ContentGenerationPanel";

afterEach(cleanup);

function Harness() {
  const [incomingPrompt, setIncomingPrompt] = useState<IncomingContentPrompt | null>(null);
  return (
    <LangProvider initialLang="ru" initialSource="saved">
      <TrendingVideoTemplatesSection
        lang="ru"
        onSelectTemplate={(tpl) =>
          setIncomingPrompt({
            seq: Date.now() + Math.random(),
            item: {
              model: tpl.model ?? "seedance-2-fast",
              prompt: tpl.prompt.ru,
              aspect: tpl.aspect,
              params: {
                ...(tpl.duration ? { duration: tpl.duration } : {}),
                ...(typeof tpl.sound === "boolean" ? { sound: tpl.sound } : {}),
              },
            },
            template: {
              id: tpl.id,
              title: tpl.title.ru,
              inputSlots: tpl.inputSlots,
              inputHint: tpl.inputHint?.ru,
            },
          })
        }
      />
      <ContentGenerationPanel
        groups={["video", "image"]}
        onCreated={vi.fn()}
        onOpenChat={vi.fn()}
        galleryImages={[]}
        incomingPrompt={incomingPrompt}
      />
    </LangProvider>
  );
}

describe("20 трендовых видеошаблонов", () => {
  it("содержит ровно 20 валидных шаблонов с локальными mp4/webp, реальными моделями и без запрещённых слов", () => {
    expect(TRENDING_VIDEO_TEMPLATES).toHaveLength(20);
    const ids = new Set(TRENDING_VIDEO_TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(20);

    // Все 20 входят в общий каталог VIDEO_TEMPLATES
    for (const tpl of TRENDING_VIDEO_TEMPLATES) {
      expect(VIDEO_TEMPLATES.some((v) => v.id === tpl.id)).toBe(true);
    }

    const serialized = JSON.stringify(TRENDING_VIDEO_TEMPLATES);
    expect(serialized).not.toContain("—");
    expect(serialized).not.toContain("{{");
    expect(serialized).not.toMatch(/higgsfield|kie.ai|zernio|supabase|тариф|цех|производство|контент-завод/i);

    const activeVideoModelIds = new Set(
      CONTENT_MODELS.filter((m) => m.group === "video" && !m.later).map((m) => m.id),
    );

    for (const tpl of TRENDING_VIDEO_TEMPLATES) {
      expect(tpl.model).toBeTruthy();
      expect(activeVideoModelIds.has(tpl.model!)).toBe(true);
      expect(tpl.aspect).toBe("9:16");
      expect(tpl.duration).toBeGreaterThanOrEqual(4);
      expect(tpl.inputSlots?.length).toBeGreaterThanOrEqual(1);
      expect(tpl.videoUrl).toMatch(/^\/templates\/video\/\d{2}-[a-z0-9-]+\.mp4$/);
      expect(tpl.posterUrl).toMatch(/^\/templates\/video\/\d{2}-[a-z0-9-]+\.webp$/);

      const mp4 = path.join(process.cwd(), "public", tpl.videoUrl!);
      const webp = path.join(process.cwd(), "public", tpl.posterUrl!);
      expect(existsSync(mp4), `Missing ${mp4}`).toBe(true);
      expect(statSync(mp4).size).toBeGreaterThan(50_000);
      expect(existsSync(webp), `Missing ${webp}`).toBe(true);
      expect(statSync(webp).size).toBeGreaterThan(5_000);
    }

    // splash-transition требует 2 кадра (firstFrame + lastFrame)
    const splash = TRENDING_VIDEO_TEMPLATES.find((t) => t.id === "splash-transition")!;
    expect(splash.inputSlots).toEqual(["firstFrame", "lastFrame"]);
    const splashModel = contentModel(splash.model);
    expect(splashModel.slots).toContain("firstFrame");
    expect(splashModel.slots).toContain("lastFrame");

    // rap-god поддерживает фото + опциональный голос (audioRefs) и встроенный звук
    const rap = TRENDING_VIDEO_TEMPLATES.find((t) => t.id === "rap-god")!;
    expect(rap.inputSlots).toEqual(["firstFrame", "audioRefs"]);
    const rapModel = contentModel(rap.model);
    expect(rapModel.slots).toContain("firstFrame");
    expect(rapModel.slots).toContain("audioRefs");
    expect(rapModel.builtInSound).toBe(true);

    // Проверка строгого монохрома в компоненте
    const src = readFileSync("src/components/cabinet/TrendingVideoTemplatesSection.tsx", "utf8");
    expect(src).not.toContain("—");
    expect(src).not.toMatch(/#2[Ee]2[Ee]2[Ee]/);
    expect(src).not.toMatch(/(bg|text|border)-(green|emerald|purple|violet|yellow|amber|blue)-/);
  });

  it("фильтрует по категориям и при клике автоматически выбирает модель, промпт и нужные слоты", async () => {
    render(<Harness />);

    expect(screen.getByTestId("trending-video-grid").children).toHaveLength(36);

    // Фильтр по категориям
    const allCurated = [...TRENDING_VIDEO_TEMPLATES, ...COMMUNITY_VIDEO_PROMPTS];
    expect(COMMUNITY_VIDEO_PROMPTS).toHaveLength(16);
    for (const tpl of COMMUNITY_VIDEO_PROMPTS) {
      expect(VIDEO_TEMPLATES.some((v) => v.id === tpl.id)).toBe(true);
      expect(CONTENT_MODELS.some((m) => m.id === tpl.model)).toBe(true);
      expect(existsSync(path.join(process.cwd(), "public", tpl.videoUrl!.replace(/^\//, "")))).toBe(true);
      expect(existsSync(path.join(process.cwd(), "public", tpl.posterUrl!.replace(/^\//, "")))).toBe(true);
    }
    const proSerialized = JSON.stringify(COMMUNITY_VIDEO_PROMPTS);
    expect(proSerialized).not.toMatch(/higgsfield|kling|virale|pinterest|runway|midjourney|chatplace|supabase|zernio|lionsgate/i);

    for (const cat of VIDEO_TEMPLATE_CATEGORIES) {
      fireEvent.click(screen.getByTestId("trending-video-cat-" + cat.id));
      const expected = allCurated.filter((t) => t.category === cat.id).length;
      expect(screen.getByTestId("trending-video-grid").children).toHaveLength(expected);
    }
    fireEvent.click(screen.getByTestId("trending-video-cat-all"));
    expect(screen.getByTestId("trending-video-grid").children).toHaveLength(36);

    // Клик по splash-transition -> Seedance 2.0 Pro + слоты firstFrame и lastFrame
    const splash = TRENDING_VIDEO_TEMPLATES.find((t) => t.id === "splash-transition")!;
    fireEvent.click(screen.getByTestId("trending-video-use-splash-transition"));
    await waitFor(() => {
      expect(screen.getByTestId("content-template-chip")).toHaveAttribute("data-template-id", "splash-transition");
    });
    expect(screen.getByTestId("content-slot-firstFrame")).toHaveAttribute("data-template-expected", "true");
    expect(screen.getByTestId("content-slot-lastFrame")).toHaveAttribute("data-template-expected", "true");
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    expect(textarea.value).toBe(splash.prompt.ru);

    // Клик по rap-god -> Muse Video 2.0 + слоты firstFrame и audioRefs (без lastFrame)
    const rap = TRENDING_VIDEO_TEMPLATES.find((t) => t.id === "rap-god")!;
    fireEvent.click(screen.getByTestId("trending-video-use-rap-god"));
    await waitFor(() => {
      expect(screen.getByTestId("content-template-chip")).toHaveAttribute("data-template-id", "rap-god");
    });
    expect(screen.getByTestId("content-slot-firstFrame")).toHaveAttribute("data-template-expected", "true");
    expect(screen.getByTestId("content-slot-audioRefs")).toHaveAttribute("data-template-expected", "true");
    expect(screen.queryByTestId("content-slot-lastFrame")).toBeNull();
    expect(textarea.value).toBe(rap.prompt.ru);
  });
});
