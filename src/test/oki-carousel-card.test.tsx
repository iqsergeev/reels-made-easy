import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { OkiCarouselCard } from "@/components/cabinet/OkiCarouselCard";
import { parseOkiCarouselScript } from "@/lib/oki-carousel-script";

const mocks = vi.hoisted(() => ({
  createCarouselFromChat: vi.fn(),
  updateCarousel: vi.fn(),
  listGeneratedContent: vi.fn(),
  listCommunityTemplates: vi.fn(),
  uploadChatAttachment: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/carousel.functions", () => ({
  createCarouselFromChat: (...args: unknown[]) => mocks.createCarouselFromChat(...args),
  updateCarousel: (...args: unknown[]) => mocks.updateCarousel(...args),
  carouselBackgroundStatus: vi.fn().mockResolvedValue({ ok: true, items: [] }),
  carouselBackgroundImage: vi.fn().mockResolvedValue({ ok: false }),
  renderCarouselSlidePngFn: vi.fn().mockResolvedValue({ ok: false }),
  renderCarouselZipFn: vi.fn().mockResolvedValue({ ok: false }),
}));

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: (...args: unknown[]) => mocks.listGeneratedContent(...args),
}));

vi.mock("@/lib/community-templates.functions", () => ({
  listCommunityTemplates: (...args: unknown[]) => mocks.listCommunityTemplates(...args),
}));

vi.mock("@/lib/chat-attachments", () => ({
  checkChatAttachment: () => null,
  storageRef: (p: string) => "storage://" + p,
  uploadChatAttachment: (...args: unknown[]) => mocks.uploadChatAttachment(...args),
}));

const SAMPLE_REPLY = [
  "Слайд 1: Как делать сильные карусели",
  "Простой план на 4 шага.",
  "Слайд 2: Начни с боли аудитории",
  "Первый экран решает всё.",
  "Слайд 3: Один слайд - одна мысль",
  "Не перегружай экран текстом.",
  "Слайд 4: Сохрани, чтобы не потерять",
  "Пиши в комментариях, если было полезно.",
].join("\n");

describe("OkiCarouselCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listGeneratedContent.mockResolvedValue({ items: [] });
    mocks.listCommunityTemplates.mockResolvedValue({ ok: true, templates: [] });
  });

  it("renders prefilled form with default format Post (3:4) and creates carousel inline in chat", async () => {
    const script = parseOkiCarouselScript("Сделай карусель", SAMPLE_REPLY)!;
    mocks.createCarouselFromChat.mockImplementation(async ({ data }: { data: { doc: unknown; aspect: string } }) => ({
      ok: true,
      id: "car-123",
      doc: data.doc,
      aspect: data.aspect,
      creditsCharged: 0,
      creditsBalance: 90,
      bgFallback: false,
    }));

    render(<OkiCarouselCard userPrompt="Сделай карусель" script={script} lang="ru" username="@test" />);

    const textarea = screen.getByTestId("oki-carousel-script-input") as HTMLTextAreaElement;
    expect(textarea.value).toContain("Слайд 1: Как делать сильные карусели");

    // Формат «Пост (3:4)» выбран по умолчанию
    const postBtn = screen.getByTestId("oki-carousel-format-3x4");
    expect(postBtn.textContent).toContain("Пост (3:4)");
    expect(screen.getByTestId("oki-carousel-format-4x5").textContent).toContain("Пост (4:5)");
    expect(postBtn.className).toContain("bg-foreground");

    // Выбираем стиль и запускаем генерацию
    fireEvent.click(screen.getByTestId("oki-carousel-style-dark-cinema"));
    fireEvent.click(screen.getByTestId("oki-carousel-submit"));

    await waitFor(() => {
      expect(mocks.createCarouselFromChat).toHaveBeenCalledTimes(1);
    });
    const callArg = mocks.createCarouselFromChat.mock.calls[0]![0] as { data: { aspect: string; tool: string; doc: { preset: string } } };
    expect(callArg.data.aspect).toBe("3:4");
    expect(callArg.data.tool).toBe("designer");
    expect(callArg.data.doc.preset).toBe("dark-cinema");

    await waitFor(() => {
      expect(screen.getByTestId("oki-carousel-result")).toBeTruthy();
    });
    expect(screen.getByText(/Сохранено в «Мой контент»/)).toBeTruthy();
    expect(screen.getByText(/Списано 0 кредитов/)).toBeTruthy();
  });

  it("shows an inline insufficient-credits card without leaving chat", async () => {
    const script = parseOkiCarouselScript("Сделай карусель", SAMPLE_REPLY)!;
    mocks.createCarouselFromChat.mockResolvedValue({
      ok: false,
      error: "no_credits",
      balance: 4,
      cost: 10,
    });

    render(<OkiCarouselCard userPrompt="Сделай карусель" script={script} lang="ru" />);
    fireEvent.click(screen.getByTestId("oki-carousel-tool-ai"));
    fireEvent.click(screen.getByTestId("oki-carousel-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("oki-carousel-no-credits")).toBeTruthy();
    });
    expect(screen.getByText(/Не хватает кредитов/)).toBeTruthy();
    expect(screen.getByText(/на балансе 4/)).toBeTruthy();
  });

  it("opens inline reference picker with user content and templates", async () => {
    const script = parseOkiCarouselScript("Сделай карусель", SAMPLE_REPLY)!;
    mocks.listGeneratedContent.mockResolvedValue({
      items: [
        {
          id: "g-1",
          kind: "image",
          status: "ready",
          prompt: "Мой референс",
          url: "https://example.com/ref.jpg",
          posterUrl: null,
          params: {},
        },
      ],
    });

    render(<OkiCarouselCard userPrompt="Сделай карусель" script={script} lang="ru" />);
    fireEvent.click(screen.getByTestId("oki-carousel-ref-picker-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("oki-carousel-ref-picker")).toBeTruthy();
      expect(screen.getByText("Мой референс")).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Мой референс"));
    await waitFor(() => {
      expect(screen.getByTestId("oki-carousel-ref-selected")).toBeTruthy();
    });
  });
});
