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
  it("данные: 38 видео-шаблонов (18 базовых + 20 трендовых) и 16 картинок, без длинного тире, без «вы» и без запрещённых брендов, все медиафайлы на месте", () => {
    expect(VIDEO_TEMPLATES).toHaveLength(38);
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
      wrapRu(<PromptTemplates templates={VIDEO_TEMPLATES} lang="ru" defaultOpen onPick={vi.fn()} testId="video-templates" />);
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

  it("Видео: внутри экрана генерации нет дублирующей галереи шаблонов, поле ввода на месте", () => {
    wrapRu(<VideoStudio />);
    expect(screen.queryByTestId("video-templates")).toBeNull();
    expect(screen.queryAllByTestId("video-templates-card")).toHaveLength(0);
    expect(screen.getByTestId("video-composer-input")).toBeTruthy();
  });

  it("модалка закрывается по Escape, крестику и клику по фону", () => {
    wrapRu(<PromptTemplates templates={VIDEO_TEMPLATES} lang="ru" defaultOpen onPick={vi.fn()} testId="video-templates" />);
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

  it("Картинки: внутри экрана генерации нет дублирующей галереи шаблонов, поле ввода и отправка на месте", () => {
    wrapRu(<ImageStudio />);
    expect(screen.queryByTestId("image-templates")).toBeNull();
    expect(screen.queryAllByTestId("image-templates-card")).toHaveLength(0);
    expect(screen.getByTestId("studio-input")).toBeTruthy();
    expect(screen.getByTestId("studio-send")).toBeTruthy();
  });
});
