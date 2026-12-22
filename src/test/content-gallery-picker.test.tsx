import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ContentGenerationPanel } from "@/components/cabinet/ContentGenerationPanel";
import type { GeneratedItem } from "@/lib/content.functions";
import { LangProvider } from "@/lib/i18n";

const createGenerationMock = vi.fn(async (_arg: unknown) => ({
  ok: true as const,
  items: [],
  item: null,
  stub: true,
}));
const uploadChatAttachmentMock = vi.fn(async (_file: File) => ({
  path: "u1/chat/carousel-1.jpg",
  url: "https://storage.test/carousel-1.jpg",
}));
const uploadedRef = "storage://chat-attachments/u1/chat/mxyiwyn6-kp1s2m-IMAGE_2026-11-13.jpg";

vi.mock("@/lib/content.functions", () => ({
  createGeneration: (arg: unknown) => createGenerationMock(arg),
}));
vi.mock("@/lib/content-prompt.functions", () => ({
  writeContentPrompt: vi.fn(async () => ({ ok: true, prompt: "test" })),
}));
vi.mock("@/lib/chat-attachments", () => ({
  uploadChatAttachment: (file: File) => uploadChatAttachmentMock(file),
  storageRef: (path: string) => `storage://chat-attachments/${path}`,
}));
vi.mock("@/lib/image-refs.functions", () => ({
  listImageReferences: vi.fn(async () => ({
    ok: true as const,
    items: [
      {
        id: "up-1",
        name: "IMAGE_2026-11-13.jpg",
        ref: uploadedRef,
        url: "https://storage.test/signed/IMAGE_2026-11-13.jpg",
        createdAt: "2026-12-22T09:50:00Z",
      },
    ],
  })),
}));
vi.mock("@/lib/carousel-render", () => ({
  renderSlideJpeg: vi.fn(async () => new Uint8Array([1, 2, 3])),
}));
vi.mock("@/components/cabinet/CarouselParts", () => ({
  SlideCanvas: ({ index }: { index: number }) => <canvas data-testid={`slide-canvas-${index}`} />,
}));

afterEach(() => {
  cleanup();
  createGenerationMock.mockClear();
  uploadChatAttachmentMock.mockClear();
});

const base = { params: {}, status: "ready" as const, live: false, hidden: false };
const generatedImage: GeneratedItem = {
  ...base,
  id: "img-1",
  kind: "image",
  model: "gpt-image-2",
  prompt: "Аврора в студии",
  url: "https://storage.test/img-1.png",
  aspect: "9:16",
  createdAt: "2026-12-22T12:25:00Z",
};
const carouselDoc = {
  v: 1,
  topic: "Зарядка",
  angle: "checklist",
  label: "ЗАРЯДКА",
  slides: [{ title: "Слайд 1" }, { title: "Слайд 2" }],
  caption: "",
  palette: "night",
  font: "inter",
  format: "designer",
  bgIds: [],
};
const carousel: GeneratedItem = {
  ...base,
  id: "car-1",
  kind: "carousel",
  model: "carousel-designer",
  prompt: "Зарядка",
  params: { carousel: JSON.stringify(carouselDoc) },
  url: null,
  aspect: "4:5",
  createdAt: "2026-12-15T02:56:00Z",
};

const renderPanel = (items: GeneratedItem[]) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ContentGenerationPanel
        groups={["video", "image"]}
        showBannerLink={false}
        onCreated={() => undefined}
        onOpenChat={() => undefined}
        galleryImages={items.filter((g) => g.kind === "image")}
        galleryItems={items}
      />
    </LangProvider>,
  );

const openImageGallery = async () => {
  const slot =
    screen.queryByTestId("content-slot-imageRefs") ??
    screen.queryByTestId("content-slot-firstFrame") ??
    screen.getByTestId("content-slot-refs");
  fireEvent.click(slot);
  fireEvent.click(screen.getByTestId("content-slot-gallery"));
  await screen.findByText("Выбери картинку");
};

describe("шторка «Выбери картинку» в панели генерации", () => {
  it("показывает ранее загруженные картинки, даже если сгенерированных картинок нет", async () => {
    renderPanel([]);
    await openImageGallery();
    await waitFor(() =>
      expect(screen.getByTestId("content-gallery-item-upload-up-1")).toBeInTheDocument(),
    );
    expect(screen.queryByText("Пока нет картинок")).toBeNull();
    const img = screen.getByTestId("content-gallery-item-upload-up-1").querySelector("img");
    expect(img?.getAttribute("src")).toBe("https://storage.test/signed/IMAGE_2026-11-13.jpg");
  });

  it("выбор загруженной картинки кладёт в слот стабильный storage:// адрес", async () => {
    renderPanel([]);
    await openImageGallery();
    const tile = await screen.findByTestId("content-gallery-item-upload-up-1");
    fireEvent.click(tile);
    fireEvent.change(screen.getByTestId("content-prompt"), {
      target: { value: "Герой смотрит в камеру" },
    });
    fireEvent.click(screen.getByTestId("content-generate"));
    await waitFor(() => expect(createGenerationMock).toHaveBeenCalledTimes(1));
    expect(JSON.stringify(createGenerationMock.mock.calls[0]?.[0])).toContain(uploadedRef);
    expect(JSON.stringify(createGenerationMock.mock.calls[0]?.[0])).not.toContain(
      "https://storage.test/signed/",
    );
  });

  it("показывает сгенерированные картинки и слайды каруселей", async () => {
    renderPanel([generatedImage, carousel]);
    await openImageGallery();
    expect(screen.getByTestId("content-gallery-item-img-1")).toBeInTheDocument();
    expect(screen.getByTestId("content-gallery-item-car-1-slide-0")).toBeInTheDocument();
    expect(screen.getByTestId("content-gallery-item-car-1-slide-1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Карусели" }));
    expect(screen.queryByTestId("content-gallery-item-img-1")).toBeNull();
    expect(screen.getByTestId("content-gallery-item-car-1-slide-0")).toBeInTheDocument();
  });

  it("выбор слайда карусели рендерит его в JPEG, загружает и прикрепляет как референс", async () => {
    renderPanel([carousel]);
    await openImageGallery();
    fireEvent.click(screen.getByTestId("content-gallery-item-car-1-slide-1"));
    await waitFor(() => expect(uploadChatAttachmentMock).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByTestId("content-prompt"), {
      target: { value: "@", selectionStart: 1 },
    });
    expect(await screen.findByText("Прикреплённые")).toBeInTheDocument();
  });

  it("загруженные картинки доступны и в меню по @", async () => {
    renderPanel([]);
    const prompt = screen.getByTestId("content-prompt") as HTMLTextAreaElement;
    fireEvent.change(prompt, { target: { value: "Герой @", selectionStart: 7 } });
    expect(await screen.findByTestId("content-at-option-gallery-upload-up-1")).toBeInTheDocument();
  });
});
