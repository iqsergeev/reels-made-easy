import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyContent } from "@/components/cabinet/MyContent";
import type { GeneratedItem } from "@/lib/content.functions";
import { LangProvider } from "@/lib/i18n";

const mockItems: GeneratedItem[] = [
  {
    id: "img-1",
    kind: "image",
    model: "nano-banana-pro",
    prompt: "Портрет эксперта в студии",
    params: { size: "2K" },
    status: "ready",
    url: "https://cdn.example.com/img-1.jpg",
    live: true,
    aspect: "4:5",
    hidden: false,
    createdAt: "2026-12-22T09:00:00Z",
  },
  {
    id: "vid-1",
    kind: "video",
    model: "seedance-2-fast",
    prompt: "Динамичный пролёт камеры по городу",
    params: { quality: "720p", duration: 6, sound: false, ref_imageRefs: ["https://cdn.example.com/ref-a.jpg"] },
    status: "ready",
    url: "https://cdn.example.com/vid-1.mp4",
    live: true,
    aspect: "9:16",
    hidden: false,
    createdAt: "2026-12-22T08:30:00Z",
  },
];

const listGeneratedContent = vi.fn(async () => ({ ok: true as const, items: mockItems, live: true }));
const createGeneration = vi.fn(async (arg: { data: { model: string; prompt: string; aspect: string; params: Record<string, unknown> } }) => ({
  ok: true as const,
  stub: false,
  item: {
    id: "gen-new-1",
    kind: arg.data.model === "kling-avatar" ? ("avatar" as const) : arg.data.model.startsWith("nano") || arg.data.model.startsWith("gpt") ? ("image" as const) : ("video" as const),
    model: arg.data.model,
    prompt: arg.data.prompt,
    params: arg.data.params,
    status: "processing" as const,
    url: null,
    live: true,
    aspect: arg.data.aspect,
    hidden: false,
    createdAt: "2026-12-22T10:00:00Z",
  },
  items: [
    {
      id: "gen-new-1",
      kind: arg.data.model === "kling-avatar" ? ("avatar" as const) : arg.data.model.startsWith("nano") || arg.data.model.startsWith("gpt") ? ("image" as const) : ("video" as const),
      model: arg.data.model,
      prompt: arg.data.prompt,
      params: arg.data.params,
      status: "processing" as const,
      url: null,
      live: true,
      aspect: arg.data.aspect,
      hidden: false,
      createdAt: "2026-12-22T10:00:00Z",
    },
  ],
}));
const setGeneratedHidden = vi.fn(async () => ({ ok: true as const }));
const scheduleGeneratedContent = vi.fn(async () => ({ ok: true as const, scheduledFor: null }));
const uploadChatAttachment = vi.fn(async (file: File) => ({ path: `u1/${file.name}` }));

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: () => listGeneratedContent(),
  createGeneration: (arg: { data: { model: string; prompt: string; aspect: string; params: Record<string, unknown> } }) => createGeneration(arg),
  setGeneratedHidden: () => setGeneratedHidden(),
  scheduleGeneratedContent: () => scheduleGeneratedContent(),
  updateCarousel: vi.fn(),
  carouselBackgroundImage: vi.fn(),
  carouselBackgroundStatus: vi.fn(),
}));

const writeContentPrompt = vi.fn(async (_a: unknown) => ({ ok: true as const, prompt: "Готовый промпт от OKI" }));
vi.mock("@/lib/content-prompt.functions", () => ({ writeContentPrompt: (a: unknown) => writeContentPrompt(a) }));

vi.mock("@/lib/chat-attachments", () => ({
  uploadChatAttachment: (file: File) => uploadChatAttachment(file),
  storageRef: (path: string) => `storage://chat-attachments/${path}`,
}));

vi.mock("@/lib/calendar-reel.functions", () => ({ unscheduleCalendarReel: vi.fn(),
  rescheduleCalendarReel: vi.fn(async () => ({ ok: true, scheduledFor: "2026-12-23T09:00:00Z" })),
}));

vi.mock("@/lib/generated-cache", () => ({
  readGeneratedCache: () => null,
  writeGeneratedCache: () => undefined,
}));

const wrap = () =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <MyContent initialFilter="all" onOpenMediaplan={() => undefined} items={[]} nowMs={Date.parse("2026-12-22T11:00:00Z")} views={new Map()} reelCard={() => null} onOpenDay={() => undefined} />
    </LangProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

afterEach(cleanup);

describe("«Мой контент»: кнопка «Использовать промпт» в окне просмотра", () => {
  it("переносит промпт, модель, формат, параметры и референсы в панель генерации", async () => {
    wrap();
    const cards = await screen.findAllByTestId("content-card");
    fireEvent.click(cards[1]!.querySelector("button")!);
    const btn = await screen.findByTestId("content-modal-use-prompt");
    expect(btn.textContent).toContain("Использовать промпт");
    expect(screen.getByTestId("content-modal-actions").contains(btn)).toBe(true);
    fireEvent.click(btn);

    await waitFor(() => expect((screen.getByTestId("content-prompt") as HTMLTextAreaElement).value).toBe("Динамичный пролёт камеры по городу"));
    expect(screen.queryByTestId("content-modal-use-prompt")).toBeNull();
    expect(screen.getByTestId("content-model").textContent).toContain("Seedance 2.0 Fast");

    fireEvent.change(screen.getByTestId("content-prompt"), { target: { value: "Динамичный пролёт камеры по городу, ночь" } });
    fireEvent.click(screen.getByTestId("content-generate"));
    await waitFor(() => expect(createGeneration).toHaveBeenCalledTimes(1));
    expect(createGeneration.mock.calls[0]?.[0]).toMatchObject({
      data: {
        model: "seedance-2-fast",
        prompt: "Динамичный пролёт камеры по городу, ночь",
        aspect: "9:16",
        params: { duration: 6, quality: "720p", sound: false, ref_imageRefs: "https://cdn.example.com/ref-a.jpg" },
      },
    });
  });

  it("не показывает кнопку без промпта в исходнике", () => {
    const src = readFileSync("src/components/cabinet/ContentItemModal.tsx", "utf8");
    expect(src).toContain("genItem.prompt && onUsePrompt");
    expect(src).not.toContain("#2E2E2E");
  });
});
