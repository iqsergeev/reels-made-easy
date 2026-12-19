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

describe("шаблоны промптов (1.521)", () => {
  it("данные: 6-8 шаблонов, без длинного тире и без «вы»", () => {
    for (const list of [VIDEO_TEMPLATES, IMAGE_TEMPLATES]) {
      expect(list.length).toBeGreaterThanOrEqual(6);
      expect(list.length).toBeLessThanOrEqual(8);
      const all = JSON.stringify(list);
      expect(all).not.toContain("\u2014");
      expect(all).not.toMatch(/\b[Вв]ы\b|[Вв]аш/);
    }
    for (const t of VIDEO_TEMPLATES) expect(t.duration).toBeTruthy();
  });

  it("Видео: карточки видны, клик подставляет промпт, фокусирует поле и передаёт пресет", async () => {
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

  it("Картинки: клик подставляет промпт и формат", async () => {
    wrapRu(<ImageStudio />);
    const cards = screen.getAllByTestId("image-templates-card");
    expect(cards).toHaveLength(IMAGE_TEMPLATES.length);
    const tpl = IMAGE_TEMPLATES.find((t) => t.id === "brand-product")!;
    fireEvent.click(cards.find((c) => c.getAttribute("data-template") === tpl.id)!);
    const input = screen.getByTestId("studio-input") as HTMLTextAreaElement;
    expect(input.value).toBe(tpl.prompt.ru);
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.click(screen.getByTestId("studio-send"));
    await waitFor(() => expect(screen.getByTestId("studio-chip-aspect").textContent).toContain(tpl.aspect));
  });
});
