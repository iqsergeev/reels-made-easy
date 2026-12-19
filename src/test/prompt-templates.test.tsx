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
import { PromptTemplates, formatDimensions } from "@/components/cabinet/PromptTemplates";

beforeEach(() => { window.localStorage.clear(); expand.mockReset(); });
afterEach(cleanup);

const wrapRu = (node: React.ReactNode) => render(<LangProvider initialLang="ru" initialSource="saved">{node}</LangProvider>);

describe("шаблоны промптов (1.524)", () => {
  it("данные: 18 видео-шаблонов и 16 картинок, без длинного тире, без «вы» и без запрещённых брендов, все медиафайлы на месте", () => {
    expect(VIDEO_TEMPLATES).toHaveLength(18);
    expect(IMAGE_TEMPLATES).toHaveLength(16);
    for (const list of [VIDEO_TEMPLATES, IMAGE_TEMPLATES]) {
      const all = JSON.stringify(list);
      expect(all).not.toContain("\u2014");
      expect(all).not.toMatch(/\b[Вв]ы\b|[Вв]аш/);
      expect(all).not.toMatch(/grok|xai|alibaba|kie\.ai|virale|viralia|zernio|chatplace|\bwan\b|midjourney|dall-e|openai|satori|resvg/i);
    }
    for (const t of VIDEO_TEMPLATES) {
      expect(t.duration).toBeTruthy();
      expect(t.videoUrl).toMatch(/^\/templates\/video\/.+\.mp4$/);
      expect(t.posterUrl).toMatch(/^\/templates\/video\/.+\.(jpg|webp)$/);
      const mp4Path = path.join(process.cwd(), "public", t.videoUrl!);
      const jpgPath = path.join(process.cwd(), "public", t.posterUrl!);
      expect(existsSync(mp4Path), `Missing template video: ${mp4Path}`).toBe(true);
      expect(statSync(mp4Path).size).toBeGreaterThan(50_000);
      expect(existsSync(jpgPath), `Missing template poster: ${jpgPath}`).toBe(true);
      expect(statSync(jpgPath).size).toBeGreaterThan(5_000);
    }
    expect(IMAGE_TEMPLATES).toHaveLength(16);
    for (const t of IMAGE_TEMPLATES) {
      expect(t.imageUrl).toMatch(/^\/templates\/image\/.+\.(jpg|webp)$/);
      const filePath = path.join(process.cwd(), "public", t.imageUrl!);
      expect(existsSync(filePath), `Missing template image: ${filePath}`).toBe(true);
      expect(statSync(filePath).size).toBeGreaterThan(5_000);
    }
  });

  it("Видео: высокие карточки 9:16, при наведении играет ролик без перекрывающего промпта", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    try {
      wrapRu(<VideoStudio />);
      const cards = screen.getAllByTestId("video-templates-card");
      const videos = screen.getAllByTestId("video-templates-video") as HTMLVideoElement[];
      expect(cards).toHaveLength(VIDEO_TEMPLATES.length);
      expect(screen.getAllByTestId("video-templates-poster")).toHaveLength(VIDEO_TEMPLATES.length);
      expect(videos[0]!.getAttribute("src")).toBe(VIDEO_TEMPLATES[0]!.videoUrl);
      expect(cards[0]!.innerHTML).toContain("aspect-[9/16]");
      expect(screen.queryAllByTestId("video-templates-prompt-overlay")).toHaveLength(0);

      fireEvent.mouseEnter(cards[0]!);
      expect(playSpy).toHaveBeenCalledTimes(1);
      expect(cards[0]!.getAttribute("data-active")).toBe("true");
      // на карточке только название, без текста промпта
      expect(cards[0]!.textContent).not.toContain(VIDEO_TEMPLATES[0]!.prompt.ru);
      fireEvent.mouseLeave(cards[0]!);
      expect(pauseSpy).toHaveBeenCalledTimes(1);
      expect(cards[0]!.getAttribute("data-active")).toBe("false");
    } finally {
      playSpy.mockRestore();
      pauseSpy.mockRestore();
    }
  });

  it("Видео: клик открывает модалку с промптом и форматом, «Использовать шаблон» подставляет и закрывает", async () => {
    wrapRu(<VideoStudio />);
    const cards = screen.getAllByTestId("video-templates-card");
    const tpl = VIDEO_TEMPLATES[0]!;
    fireEvent.click(cards.find((c) => c.getAttribute("data-template") === tpl.id)!);
    const dialog = screen.getByRole("dialog");
    expect(screen.getByTestId("video-templates-modal-prompt").textContent).toBe(tpl.prompt.ru);
    const fmt = screen.getByTestId("video-templates-modal-format").textContent!;
    expect(fmt).toContain(formatDimensions(tpl.aspect));
    expect(fmt).toMatch(/\d+×\d+/);
    expect(dialog.textContent).toContain("Скопировать промпт");
    expect(screen.getByTestId("video-templates-modal-video").getAttribute("src")).toBe(tpl.videoUrl);
    // промпт ещё не подставлен
    expect((screen.getByTestId("video-composer-input") as HTMLTextAreaElement).value).toBe("");

    fireEvent.click(screen.getByText("Использовать шаблон"));
    expect(screen.queryByRole("dialog")).toBeNull();
    const input = screen.getByTestId("video-composer-input") as HTMLTextAreaElement;
    expect(input.value).toBe(tpl.prompt.ru);
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.submit(screen.getByTestId("video-composer"));
    await waitFor(() => expect(expand).toHaveBeenCalled());
    expect(expand.mock.calls[0]![0]).toMatchObject({ data: { duration: tpl.duration, aspect: tpl.aspect } });
  });

  it("модалка закрывается по Escape, крестику и клику по фону", () => {
    wrapRu(<VideoStudio />);
    const open = () => fireEvent.click(screen.getAllByTestId("video-templates-card")[0]!);
    open();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    fireEvent.click(screen.getByTestId("video-templates-modal-close"));
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    fireEvent.click(screen.getByTestId("video-templates-modal-backdrop"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("PromptTemplates: картинка с imageUrl открывает модалку и onSelect получает шаблон", () => {
    const onPick = vi.fn();
    const tpl = { ...IMAGE_TEMPLATES[0]!, imageUrl: "/templates/image/x.jpg" };
    wrapRu(<PromptTemplates templates={[tpl]} lang="ru" defaultOpen onPick={onPick} testId="t" />);
    fireEvent.click(screen.getByTestId("t-card"));
    expect(screen.getByTestId("t-modal-image").getAttribute("src")).toBe(tpl.imageUrl);
    expect(screen.getByTestId("t-modal-format").textContent).toContain(formatDimensions(tpl.aspect));
    fireEvent.click(screen.getByTestId("t-modal-use"));
    expect(onPick).toHaveBeenCalledWith(tpl);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Картинки: 16 живых карточек с превью-картинками, модалка с промптом и подстановка по кнопке", async () => {
    wrapRu(<ImageStudio />);
    const cards = screen.getAllByTestId("image-templates-card");
    const posters = screen.getAllByTestId("image-templates-poster") as HTMLImageElement[];

    expect(cards).toHaveLength(IMAGE_TEMPLATES.length);
    expect(posters).toHaveLength(IMAGE_TEMPLATES.length);
    expect(posters[0]!.getAttribute("src")).toBe(IMAGE_TEMPLATES[0]!.imageUrl);

    const tpl = IMAGE_TEMPLATES.find((t) => t.id === "brand-product")!;
    fireEvent.click(cards.find((c) => c.getAttribute("data-template") === tpl.id)!);

    const modal = screen.getByTestId("image-templates-modal");
    expect(modal.textContent).toContain(tpl.title.ru);
    expect(modal.textContent).toContain(tpl.prompt.ru);
    expect(modal.textContent).toContain(tpl.aspect);

    fireEvent.click(screen.getByTestId("image-templates-modal-use"));
    expect(screen.queryByTestId("image-templates-modal")).toBeNull();

    const input = screen.getByTestId("studio-input") as HTMLTextAreaElement;
    expect(input.value).toBe(tpl.prompt.ru);
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.click(screen.getByTestId("studio-send"));
    await waitFor(() => expect(screen.getByTestId("studio-chip-aspect").textContent).toContain(tpl.aspect));
  });
});
