import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ContentGenerationPanel } from "@/components/cabinet/ContentGenerationPanel";
import type { AudioRefItem, GeneratedItem } from "@/lib/content.functions";
import { LangProvider } from "@/lib/i18n";

const createGenerationMock = vi.fn(async () => ({ ok: false as const, error: "unavailable" as const }));

vi.mock("@/lib/content.functions", () => ({
  createGeneration: (...args: unknown[]) => createGenerationMock(...(args as [])),
}));
vi.mock("@/lib/content-prompt.functions", () => ({
  writeContentPrompt: vi.fn(async () => ({ ok: true, prompt: "test" })),
}));

afterEach(() => {
  cleanup();
  createGenerationMock.mockClear();
});

const gallery: GeneratedItem[] = [
  {
    id: "img-portrait",
    kind: "image",
    model: "nano-banana-pro",
    prompt: "Портрет героя на закате",
    params: { size: "1K" },
    status: "ready",
    url: "https://storage.test/portrait.jpg",
    live: false,
    aspect: "4:5",
    hidden: false,
    createdAt: "2026-12-22T09:00:00Z",
  },
  {
    id: "img-city",
    kind: "image",
    model: "nano-banana-2",
    prompt: "Ночной город в неоне",
    params: { size: "1K" },
    status: "ready",
    url: "https://storage.test/city.jpg",
    live: false,
    aspect: "9:16",
    hidden: false,
    createdAt: "2026-12-22T08:00:00Z",
  },
  {
    id: "vid-car",
    kind: "video",
    model: "muse-video-2",
    prompt: "Проезд машины по трассе",
    params: { duration: 6, quality: "720p" },
    status: "ready",
    url: "https://storage.test/car.mp4",
    live: false,
    aspect: "9:16",
    hidden: false,
    createdAt: "2026-12-22T07:00:00Z",
  },
];

const savedAudioRefs: AudioRefItem[] = [
  {
    id: "tg-voice-1",
    name: "Голос из Telegram · 22.12 13:05",
    ref: "storage://chat-attachments/u/audio-refs/1766397600000-abcd1234-tg-voice.mp3",
    createdAt: "2026-12-22T10:05:00Z",
  },
];

const renderPanel = () =>
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <ContentGenerationPanel
        groups={["video", "image"]}
        showBannerLink={false}
        onCreated={() => undefined}
        onOpenChat={() => undefined}
        galleryImages={gallery.filter((g) => g.kind === "image")}
        galleryItems={gallery}
        audioRefs={savedAudioRefs}
      />
    </LangProvider>,
  );

describe("выбор референсов через @ и Muse Video 2.0 по умолчанию", () => {
  it("по умолчанию выбрана модель Muse Video 2.0", () => {
    renderPanel();
    expect(screen.getByTestId("content-model").textContent).toContain("Muse Video 2.0");
  });

  it("открывает меню по @, фильтрует, выбирает кликом, прикрепляет референс и вставляет @Image1", () => {
    renderPanel();
    const prompt = screen.getByTestId("content-prompt") as HTMLTextAreaElement;

    // Внутри слова (например email) меню не открывается
    fireEvent.change(prompt, { target: { value: "mail@test", selectionStart: 9 } });
    expect(screen.queryByTestId("content-at-menu")).toBeNull();

    // После пробела и @ меню открывается и показывает готовые элементы и «Загрузить файл…»
    fireEvent.change(prompt, { target: { value: "Сделай сцену с @", selectionStart: 16 } });
    const menu = screen.getByTestId("content-at-menu");
    expect(menu).toBeInTheDocument();
    expect(screen.getByTestId("content-at-option-gallery-img-portrait")).toBeInTheDocument();
    expect(screen.getByTestId("content-at-option-gallery-vid-car")).toBeInTheDocument();
    expect(screen.getByTestId("content-at-upload")).toHaveTextContent("Загрузить файл…");

    // Фильтрация по тексту после @
    fireEvent.change(prompt, { target: { value: "Сделай сцену с @портрет", selectionStart: 23 } });
    expect(screen.getByTestId("content-at-option-gallery-img-portrait")).toBeInTheDocument();
    expect(screen.queryByTestId("content-at-option-gallery-img-city")).toBeNull();

    // Клик выбирает референс, вставляет @Image1 и закрывает меню
    fireEvent.click(screen.getByTestId("content-at-option-gallery-img-portrait"));
    expect(screen.queryByTestId("content-at-menu")).toBeNull();
    expect(prompt.value).toBe("Сделай сцену с @Image1 ");
    expect(screen.getByText("Портрет героя на закате")).toBeInTheDocument();
  });

  it("поддерживает навигацию стрелками, выбор Enter без отправки генерации и закрытие по Esc", () => {
    renderPanel();
    const prompt = screen.getByTestId("content-prompt") as HTMLTextAreaElement;

    fireEvent.change(prompt, { target: { value: "@", selectionStart: 1 } });
    expect(screen.getByTestId("content-at-menu")).toBeInTheDocument();

    // Закрытие по Esc
    fireEvent.keyDown(prompt, { key: "Escape" });
    expect(screen.queryByTestId("content-at-menu")).toBeNull();

    // Снова открываем, выбираем второй элемент (Ночной город) стрелкой вниз и Enter
    fireEvent.change(prompt, { target: { value: "Кадр @", selectionStart: 6 } });
    fireEvent.keyDown(prompt, { key: "ArrowDown" });
    fireEvent.keyDown(prompt, { key: "Enter" });

    expect(screen.queryByTestId("content-at-menu")).toBeNull();
    expect(prompt.value).toBe("Кадр @Image1 ");
    expect(createGenerationMock).not.toHaveBeenCalled();

    // При повторном @ уже прикреплённый референс появляется в секции «Прикреплённые»
    fireEvent.change(prompt, { target: { value: "Кадр @Image1 и @", selectionStart: 16 } });
    expect(screen.getByText("Прикреплённые")).toBeInTheDocument();
    expect(screen.getByTestId("content-at-option-attached-firstFrame")).toBeInTheDocument();
  });

  it("показывает сохранённые аудио-референсы в меню @ и прикрепляет их в слот audioRefs как @Audio1", () => {
    renderPanel();
    const prompt = screen.getByTestId("content-prompt") as HTMLTextAreaElement;

    fireEvent.change(prompt, { target: { value: "Озвучь голосом @", selectionStart: 16 } });
    const audioOpt = screen.getByTestId("content-at-option-audio-tg-voice-1");
    expect(audioOpt).toBeInTheDocument();
    expect(audioOpt).toHaveTextContent("Голос из Telegram · 22.12 13:05");
    expect(audioOpt).toHaveTextContent("Аудио");
    expect(audioOpt).toHaveTextContent("@Audio1");

    // Фильтрация по слову «голос»
    fireEvent.change(prompt, { target: { value: "Озвучь голосом @голос", selectionStart: 21 } });
    expect(screen.getByTestId("content-at-option-audio-tg-voice-1")).toBeInTheDocument();
    expect(screen.queryByTestId("content-at-option-gallery-img-portrait")).toBeNull();

    // Клик прикрепляет в слот audioRefs и вставляет @Audio1
    fireEvent.click(screen.getByTestId("content-at-option-audio-tg-voice-1"));
    expect(screen.queryByTestId("content-at-menu")).toBeNull();
    expect(prompt.value).toBe("Озвучь голосом @Audio1 ");

    // Повторный @ показывает прикреплённый аудио-референс в секции «Прикреплённые»
    fireEvent.change(prompt, { target: { value: "Озвучь голосом @Audio1 и @", selectionStart: 26 } });
    expect(screen.getByTestId("content-at-option-attached-audioRefs")).toBeInTheDocument();
  });
});
