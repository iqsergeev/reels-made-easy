import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ContentGenerationPanel } from "@/components/cabinet/ContentGenerationPanel";
import { LangProvider } from "@/lib/i18n";

const createGenerationMock = vi.fn(async (_arg: unknown) => ({ ok: true as const, items: [], item: null, stub: true }));
const uploadChatAttachmentMock = vi.fn(async (file: File) => ({ path: `u1/${file.name}` }));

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

afterEach(() => {
  cleanup();
  createGenerationMock.mockClear();
  uploadChatAttachmentMock.mockClear();
});

const renderPanel = (groups: readonly ("video" | "image")[] = ["video", "image"]) =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ContentGenerationPanel
        groups={groups}
        showBannerLink={false}
        onCreated={() => undefined}
        onOpenChat={() => undefined}
        galleryImages={[]}
        galleryItems={[]}
      />
    </LangProvider>,
  );

const makeImg = (name: string) => new File(["img-bytes"], name, { type: "image/png" });

describe("мультивыбор и сортировка картинок-референсов", () => {
  it("включает multiple для imageRefs и отключает для firstFrame, загружает пачку в порядке выбора", async () => {
    renderPanel();

    // Для firstFrame multiple выключен
    fireEvent.click(screen.getByTestId("content-slot-firstFrame"));
    const singleInput = screen.getByTestId("content-slot-file-input") as HTMLInputElement;
    expect(singleInput.multiple).toBe(false);
    fireEvent.keyDown(document, { key: "Escape" });

    // Для imageRefs multiple включён
    fireEvent.click(screen.getByTestId("content-slot-imageRefs"));
    const multiInput = screen.getByTestId("content-slot-file-input") as HTMLInputElement;
    expect(multiInput.multiple).toBe(true);

    const files = [makeImg("a.png"), makeImg("b.png"), makeImg("c.png")];
    fireEvent.change(multiInput, { target: { files } });

    await waitFor(() => {
      expect(screen.getByTestId("content-ref-item-imageRefs-0")).toHaveAttribute("data-ref-name", "a.png");
      expect(screen.getByTestId("content-ref-item-imageRefs-1")).toHaveAttribute("data-ref-name", "b.png");
      expect(screen.getByTestId("content-ref-item-imageRefs-2")).toHaveAttribute("data-ref-name", "c.png");
    });

    expect(screen.getByTestId("content-ref-badge-imageRefs-0")).toHaveTextContent("@Image1");
    expect(screen.getByTestId("content-ref-badge-imageRefs-1")).toHaveTextContent("@Image2");
    expect(screen.getByTestId("content-ref-badge-imageRefs-2")).toHaveTextContent("@Image3");

    // Добавляем ещё 1 файл через кнопку «+», существующие 3 не ломаются
    fireEvent.click(screen.getByTestId("content-slot-add-imageRefs"));
    const addInput = screen.getByTestId("content-slot-file-input") as HTMLInputElement;
    fireEvent.change(addInput, { target: { files: [makeImg("d.png")] } });

    await waitFor(() => {
      expect(screen.getByTestId("content-ref-item-imageRefs-3")).toHaveAttribute("data-ref-name", "d.png");
      expect(screen.getByTestId("content-ref-badge-imageRefs-3")).toHaveTextContent("@Image4");
    });
  });

  it("переставляет порядок картинок стрелками и drag-and-drop и отправляет новый порядок в createGeneration", async () => {
    renderPanel();

    fireEvent.click(screen.getByTestId("content-slot-imageRefs"));
    const multiInput = screen.getByTestId("content-slot-file-input") as HTMLInputElement;
    fireEvent.change(multiInput, { target: { files: [makeImg("one.png"), makeImg("two.png"), makeImg("three.png")] } });

    await waitFor(() => expect(screen.getByTestId("content-ref-item-imageRefs-2")).toBeInTheDocument());

    // Стрелка вправо на 0-м элементе -> [two, one, three]
    fireEvent.click(screen.getByTestId("content-ref-move-right-imageRefs-0"));
    expect(screen.getByTestId("content-ref-item-imageRefs-0")).toHaveAttribute("data-ref-name", "two.png");
    expect(screen.getByTestId("content-ref-item-imageRefs-1")).toHaveAttribute("data-ref-name", "one.png");
    expect(screen.getByTestId("content-ref-badge-imageRefs-0")).toHaveTextContent("@Image1");
    expect(screen.getByTestId("content-ref-badge-imageRefs-1")).toHaveTextContent("@Image2");

    // Drag-and-drop 2-го элемента (three.png) на 0-ю позицию -> [three, two, one]
    const item2 = screen.getByTestId("content-ref-item-imageRefs-2");
    const item0 = screen.getByTestId("content-ref-item-imageRefs-0");
    const dt = { effectAllowed: "move", dropEffect: "move", setData: vi.fn(), getData: vi.fn(), types: ["text/plain"] };
    fireEvent.dragStart(item2, { dataTransfer: dt });
    fireEvent.dragOver(item0, { dataTransfer: dt });
    fireEvent.drop(item0, { dataTransfer: dt });
    fireEvent.dragEnd(item2, { dataTransfer: dt });

    expect(screen.getByTestId("content-ref-item-imageRefs-0")).toHaveAttribute("data-ref-name", "three.png");
    expect(screen.getByTestId("content-ref-item-imageRefs-1")).toHaveAttribute("data-ref-name", "two.png");
    expect(screen.getByTestId("content-ref-item-imageRefs-2")).toHaveAttribute("data-ref-name", "one.png");

    // Отправляем генерацию и проверяем порядок в ref_imageRefs
    fireEvent.change(screen.getByTestId("content-prompt"), { target: { value: "Сцена с @Image1 @Image2 @Image3" } });
    fireEvent.click(screen.getByTestId("content-generate"));

    await waitFor(() => expect(createGenerationMock).toHaveBeenCalledTimes(1));
    expect(createGenerationMock.mock.calls[0]?.[0]).toMatchObject({
      data: {
        params: expect.objectContaining({
          ref_imageRefs: [
            "storage://chat-attachments/u1/three.png",
            "storage://chat-attachments/u1/two.png",
            "storage://chat-attachments/u1/one.png",
          ],
        }),
      },
    });
  });

  it("поддерживает мультивыбор через «Загрузить файл…» в @-меню и drag-and-drop нескольких файлов на панель", async () => {
    renderPanel();

    // Через @-меню
    const prompt = screen.getByTestId("content-prompt") as HTMLTextAreaElement;
    fireEvent.change(prompt, { target: { value: "Герои @", selectionStart: 7 } });
    fireEvent.click(screen.getByTestId("content-at-upload"));

    const atInput = screen.getByTestId("content-at-file-input") as HTMLInputElement;
    expect(atInput.multiple).toBe(true);
    fireEvent.change(atInput, { target: { files: [makeImg("hero1.png"), makeImg("hero2.png")] } });

    await waitFor(() => {
      expect(screen.getByTestId("content-ref-item-imageRefs-0")).toHaveAttribute("data-ref-name", "hero1.png");
      expect(screen.getByTestId("content-ref-item-imageRefs-1")).toHaveAttribute("data-ref-name", "hero2.png");
      expect(prompt.value).toBe("Герои @Image1 @Image2 ");
    });

    // Drag-and-drop ещё двух файлов прямо на панель
    const glass = screen.getByTestId("content-panel-glass");
    const dropped = [makeImg("bg1.png"), makeImg("bg2.png")];
    fireEvent.drop(glass, { dataTransfer: { files: dropped, types: ["Files"] } });

    await waitFor(() => {
      expect(screen.getByTestId("content-ref-item-imageRefs-2")).toHaveAttribute("data-ref-name", "bg1.png");
      expect(screen.getByTestId("content-ref-item-imageRefs-3")).toHaveAttribute("data-ref-name", "bg2.png");
      expect(screen.getByTestId("content-ref-badge-imageRefs-3")).toHaveTextContent("@Image4");
    });
  });

  it("ограничивает количество картинок лимитом слота модели (Google Omni Flash = 6)", async () => {
    renderPanel();

    fireEvent.click(screen.getByTestId("content-model"));
    fireEvent.click(screen.getByText("Google Omni Flash"));

    fireEvent.click(screen.getByTestId("content-slot-imageRefs"));
    const multiInput = screen.getByTestId("content-slot-file-input") as HTMLInputElement;
    const files = Array.from({ length: 8 }, (_, i) => makeImg(`f${i + 1}.png`));
    fireEvent.change(multiInput, { target: { files } });

    await waitFor(() => {
      expect(screen.getByTestId("content-ref-item-imageRefs-5")).toHaveAttribute("data-ref-name", "f6.png");
    });
    expect(screen.queryByTestId("content-ref-item-imageRefs-6")).toBeNull();
    expect(screen.queryByTestId("content-slot-add-imageRefs")).toBeNull();
  });

  it("HappyWan принимает раскадровку (15 фото подряд), показывает лимиты и поддерживает мультизагрузку видео/аудио", async () => {
    renderPanel();

    fireEvent.click(screen.getByTestId("content-model"));
    fireEvent.click(screen.getByText("HappyWan"));

    expect(screen.getByTestId("content-slot-limit-imageRefs")).toHaveTextContent("до 50");
    expect(screen.getByTestId("content-slot-limit-videoRefs")).toHaveTextContent("до 10");
    expect(screen.getByTestId("content-slot-limit-audioRefs")).toHaveTextContent("до 10");

    fireEvent.click(screen.getByTestId("content-slot-imageRefs"));
    const imgInput = screen.getByTestId("content-slot-file-input") as HTMLInputElement;
    expect(imgInput.multiple).toBe(true);
    const storyboard = Array.from({ length: 15 }, (_, i) => makeImg(`frame-${i + 1}.png`));
    fireEvent.change(imgInput, { target: { files: storyboard } });

    await waitFor(() => {
      expect(screen.getByTestId("content-ref-item-imageRefs-14")).toHaveAttribute("data-ref-name", "frame-15.png");
    });
    expect(screen.getByTestId("content-slot-add-imageRefs")).toHaveTextContent("15/50");

    // Видео-референсы тоже мультизагружаются и переставляются
    fireEvent.click(screen.getByTestId("content-slot-videoRefs"));
    const vidInput = screen.getByTestId("content-slot-file-input") as HTMLInputElement;
    expect(vidInput.multiple).toBe(true);
    const videos = [
      new File(["v1"], "clip1.mp4", { type: "video/mp4" }),
      new File(["v2"], "clip2.mp4", { type: "video/mp4" }),
    ];
    fireEvent.change(vidInput, { target: { files: videos } });

    await waitFor(() => {
      expect(screen.getByTestId("content-ref-item-videoRefs-1")).toHaveAttribute("data-ref-name", "clip2.mp4");
    });
    fireEvent.click(screen.getByTestId("content-ref-move-left-videoRefs-1"));
    expect(screen.getByTestId("content-ref-item-videoRefs-0")).toHaveAttribute("data-ref-name", "clip2.mp4");

    fireEvent.change(screen.getByTestId("content-prompt"), { target: { value: "Собери видео по раскадровке" } });
    fireEvent.click(screen.getByTestId("content-generate"));

    await waitFor(() => expect(createGenerationMock).toHaveBeenCalledTimes(1));
    const call = createGenerationMock.mock.calls[0]?.[0] as { data: { model: string; params: Record<string, unknown> } };
    expect(call.data.model).toBe("happywan");
    expect((call.data.params["ref_imageRefs"] as string[]).length).toBe(15);
    expect(call.data.params["ref_videoRefs"]).toEqual([
      "storage://chat-attachments/u1/clip2.mp4",
      "storage://chat-attachments/u1/clip1.mp4",
    ]);
  });

  it("Seedance 2.6 показывает лимиты 30/10/10, а Seedance 2.0 Pro ограничивает картинки до 9", async () => {
    renderPanel();

    fireEvent.click(screen.getByTestId("content-model"));
    fireEvent.click(screen.getByText("Seedance 2.6"));
    expect(screen.getByTestId("content-slot-limit-imageRefs")).toHaveTextContent("до 30");
    expect(screen.getByTestId("content-slot-limit-videoRefs")).toHaveTextContent("до 10");
    expect(screen.getByTestId("content-slot-limit-audioRefs")).toHaveTextContent("до 10");

    fireEvent.click(screen.getByTestId("content-model"));
    fireEvent.click(screen.getByText("Seedance 2.0 Pro"));
    expect(screen.getByTestId("content-slot-limit-imageRefs")).toHaveTextContent("до 9");
    expect(screen.getByTestId("content-slot-limit-videoRefs")).toHaveTextContent("до 3");
    expect(screen.getByTestId("content-slot-limit-audioRefs")).toHaveTextContent("до 3");

    fireEvent.click(screen.getByTestId("content-slot-imageRefs"));
    const input = screen.getByTestId("content-slot-file-input") as HTMLInputElement;
    fireEvent.change(input, { target: { files: Array.from({ length: 12 }, (_, i) => makeImg(`s${i + 1}.png`)) } });

    await waitFor(() => {
      expect(screen.getByTestId("content-ref-item-imageRefs-8")).toHaveAttribute("data-ref-name", "s9.png");
    });
    expect(screen.queryByTestId("content-ref-item-imageRefs-9")).toBeNull();
    expect(screen.queryByTestId("content-slot-add-imageRefs")).toBeNull();
  });
});
