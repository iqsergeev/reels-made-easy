import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";
import { IMAGE_TEMPLATES, VIDEO_TEMPLATES } from "@/lib/prompt-templates";

const expand = vi.hoisted(() => vi.fn());
vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: async () => ({ ok: true, items: [] }),
  createGeneration: async () => ({ ok: false, error: "later" }),
  setGeneratedHidden: async () => ({ ok: true }),
}));
vi.mock("@/lib/credits.functions", () => ({ getMyCredits: async () => ({ ok: true, credits: { balance: 500, allowance: 2500, periodEnd: "" } }) }));
vi.mock("@/lib/video-studio.functions", () => ({
  expandVideoPrompt: async (arg: unknown) => (expand(arg), { ok: true, ai: true, reply: "ok", prompt: "p" }),
}));
vi.mock("@/lib/production-video-memory.functions", () => ({ prepareVideoMemory: async () => ({ ok: false }) }));
vi.mock("@/lib/production-author-copy.functions", () => ({ prepareImagePrompt: async () => ({ ok: false }) }));
vi.mock("@/lib/chat-attachments", () => ({ uploadChatAttachment: async () => ({ path: "u/x.png" }), storageRef: (p: string) => "storage://" + p }));

import { VideoStudio } from "@/components/cabinet/VideoStudio";
import { ImageStudio } from "@/components/cabinet/ImageStudio";

beforeEach(() => { window.localStorage.clear(); expand.mockReset(); });
afterEach(cleanup);

const wrapRu = (node: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{node}</LangProvider>);

describe("шаблоны промптов (1.524)", () => {
  it("данные: 8 шаблонов, без длинного тире, без «вы» и без запрещённых брендов, все медиафайлы на месте", () => {
    for (const list of [VIDEO_TEMPLATES, IMAGE_TEMPLATES]) {
      expect(list.length).toBeGreaterThanOrEqual(6);
      expect(list.length).toBeLessThanOrEqual(8);
      const all = JSON.stringify(list);
      expect(all).not.toContain("\u2014");
      expect(all).not.toMatch(/\b[Вв]ы\b|[Вв]аш/);
      expect(all).not.toMatch(/grok|xai|alibaba|kie\.ai|virale|viralia|zernio|chatplace|\bwan\b|midjourney|dall-e|openai|satori|resvg/i);
    }
    for (const t of VIDEO_TEMPLATES) {
      expect(t.duration).toBeTruthy();
      expect(t.videoUrl).toMatch(/^\/templates\/video\/.+\.mp4$/);
      expect(t.posterUrl).toMatch(/^\/templates\/video\/.+\.jpg$/);
    }
    expect(IMAGE_TEMPLATES).toHaveLength(8);
    for (const t of IMAGE_TEMPLATES) {
      expect(t.imageUrl).toMatch(/^\/templates\/image\/.+\.(jpg|webp)$/);
      const filePath = path.join(process.cwd(), "public", t.imageUrl!);
      expect(existsSync(filePath), `Missing template image: ${filePath}`).toBe(true);
      expect(statSync(filePath).size).toBeGreaterThan(5_000);
    }
  });

  it("Видео: карточки с постером и <video>, при наведении и фокусе запускается ролик и всплывает промпт", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    try {
      wrapRu(<VideoStudio />);
      const cards = screen.getAllByTestId("video-templates-card");
      const posters = screen.getAllByTestId("video-templates-poster");
      const videos = screen.getAllByTestId("video-templates-video") as HTMLVideoElement[];
      const overlays = screen.getAllByTestId("video-templates-prompt-overlay");

      expect(cards).toHaveLength(VIDEO_TEMPLATES.length);
      expect(posters).toHaveLength(VIDEO_TEMPLATES.length);
      expect(videos).toHaveLength(VIDEO_TEMPLATES.length);
      expect(overlays[0]!.getAttribute("data-active")).toBe("false");
      expect(videos[0]!.getAttribute("src")).toBe(VIDEO_TEMPLATES[0]!.videoUrl);
      expect(videos[0]!.getAttribute("poster")).toBe(VIDEO_TEMPLATES[0]!.posterUrl);

      // Hover запускает видео и показывает оверлей с промптом
      fireEvent.mouseEnter(cards[0]!);
      expect(playSpy).toHaveBeenCalledTimes(1);
      expect(overlays[0]!.getAttribute("data-active")).toBe("true");
      expect(overlays[0]!.textContent).toContain(VIDEO_TEMPLATES[0]!.prompt.ru);

      // Увод мыши ставит видео на паузу и скрывает оверлей
      fireEvent.mouseLeave(cards[0]!);
      expect(pauseSpy).toHaveBeenCalledTimes(1);
      expect(overlays[0]!.getAttribute("data-active")).toBe("false");

      // Фокус клавиатурой тоже активирует превью и оверлей
      fireEvent.focus(cards[1]!);
      expect(playSpy).toHaveBeenCalledTimes(2);
      expect(overlays[1]!.getAttribute("data-active")).toBe("true");
      fireEvent.blur(cards[1]!);
      expect(overlays[1]!.getAttribute("data-active")).toBe("false");
    } finally {
      playSpy.mockRestore();
      pauseSpy.mockRestore();
    }
  });

  it("Видео: клик подставляет промпт, фокусирует поле и передаёт пресет", async () => {
    wrapRu(<VideoStudio />);
    const cards = screen.getAllByTestId("video-templates-card");
    expect(cards).toHaveLength(VIDEO_TEMPLATES.length);
    const tpl = VIDEO_TEMPLATES.find((t) => t.id === "quote-bg")!;
    fireEvent.click(cards.find((c) => c.getAttribute("data-template") === tpl.id)!);
    const input = screen.getByTestId("video-composer-input") as HTMLTextAreaElement;
    expect(input.value).toBe(tpl.prompt.ru);
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.submit(screen.getByTestId("video-composer"));
    await waitFor(() => expect(expand).toHaveBeenCalled());
    expect(expand.mock.calls[0]![0]).toMatchObject({ data: { duration: tpl.duration, aspect: tpl.aspect } });
    // после генерации блок сворачивается, но его можно открыть снова
    await waitFor(() => expect(screen.queryAllByTestId("video-templates-card")).toHaveLength(0));
    fireEvent.click(screen.getByTestId("video-templates-toggle"));
    expect(screen.getAllByTestId("video-templates-card")).toHaveLength(VIDEO_TEMPLATES.length);
  });

  it("Картинки: живые карточки с превью, оверлей с промптом по наведению/фокусу и клик подставляет промпт и формат", async () => {
    wrapRu(<ImageStudio />);
    const cards = screen.getAllByTestId("image-templates-card");
    const imgs = screen.getAllByTestId("image-templates-image") as HTMLImageElement[];
    const overlays = screen.getAllByTestId("image-templates-prompt-overlay");

    expect(cards).toHaveLength(IMAGE_TEMPLATES.length);
    expect(imgs).toHaveLength(IMAGE_TEMPLATES.length);
    expect(overlays).toHaveLength(IMAGE_TEMPLATES.length);
    expect(imgs[0]!.getAttribute("src")).toBe(IMAGE_TEMPLATES[0]!.imageUrl);
    expect(overlays[0]!.getAttribute("data-active")).toBe("false");

    fireEvent.mouseEnter(cards[0]!);
    expect(overlays[0]!.getAttribute("data-active")).toBe("true");
    expect(overlays[0]!.textContent).toContain(IMAGE_TEMPLATES[0]!.prompt.ru);
    expect(overlays[0]!.textContent).toContain("Нажми, чтобы подставить");

    fireEvent.mouseLeave(cards[0]!);
    expect(overlays[0]!.getAttribute("data-active")).toBe("false");

    fireEvent.focus(cards[2]!);
    expect(overlays[2]!.getAttribute("data-active")).toBe("true");
    fireEvent.blur(cards[2]!);
    expect(overlays[2]!.getAttribute("data-active")).toBe("false");

    const tpl = IMAGE_TEMPLATES.find((t) => t.id === "brand-product")!;
    fireEvent.click(cards.find((c) => c.getAttribute("data-template") === tpl.id)!);
    const input = screen.getByTestId("studio-input") as HTMLTextAreaElement;
    expect(input.value).toBe(tpl.prompt.ru);
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.click(screen.getByTestId("studio-send"));
    await waitFor(() => expect(screen.getByTestId("studio-chip-aspect").textContent).toContain(tpl.aspect));
  });
});
