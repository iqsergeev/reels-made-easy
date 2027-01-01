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
    params: { quality: "720p", duration: 6 },
    status: "ready",
    url: "https://cdn.example.com/vid-1.mp4",
    live: true,
    aspect: "9:16",
    hidden: false,
    createdAt: "2026-12-22T08:30:00Z",
  },
];

const listGeneratedContent = vi.fn(async () => ({
  ok: true as const,
  items: mockItems,
  live: true,
}));
const createGeneration = vi.fn(
  async (arg: {
    data: { model: string; prompt: string; aspect: string; params: Record<string, unknown> };
  }) => ({
    ok: true as const,
    stub: false,
    item: {
      id: "gen-new-1",
      kind:
        arg.data.model === "kling-avatar"
          ? ("avatar" as const)
          : arg.data.model.startsWith("nano") || arg.data.model.startsWith("gpt")
            ? ("image" as const)
            : ("video" as const),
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
        kind:
          arg.data.model === "kling-avatar"
            ? ("avatar" as const)
            : arg.data.model.startsWith("nano") || arg.data.model.startsWith("gpt")
              ? ("image" as const)
              : ("video" as const),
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
  }),
);
const setGeneratedHidden = vi.fn(async () => ({ ok: true as const }));
const scheduleGeneratedContent = vi.fn(async () => ({ ok: true as const, scheduledFor: null }));
const uploadChatAttachment = vi.fn(async (file: File) => ({ path: `u1/${file.name}` }));

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: () => listGeneratedContent(),
  createGeneration: (arg: {
    data: { model: string; prompt: string; aspect: string; params: Record<string, unknown> };
  }) => createGeneration(arg),
  setGeneratedHidden: () => setGeneratedHidden(),
  scheduleGeneratedContent: () => scheduleGeneratedContent(),
  updateCarousel: vi.fn(),
  carouselBackgroundImage: vi.fn(),
  carouselBackgroundStatus: vi.fn(),
}));

const writeContentPrompt = vi.fn(async (_a: unknown) => ({
  ok: true as const,
  prompt: "Готовый промпт от OKI",
}));
vi.mock("@/lib/content-prompt.functions", () => ({
  writeContentPrompt: (a: unknown) => writeContentPrompt(a),
}));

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
      <MyContent initialFilter="all"
        onOpenMediaplan={() => undefined}
        items={[]}
        nowMs={Date.parse("2026-12-22T11:00:00Z")}
        views={new Map()}
        reelCard={() => null}
        onOpenDay={() => undefined}
      />
    </LangProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

afterEach(cleanup);

describe("«Мой контент»: встроенная нижняя плашка генерации", () => {
  it("показывает закрываемую подсказку про OKI без ссылки ухода в чат и переключает режимы Картинка | Видео | Аватар", async () => {
    wrap();
    await screen.findAllByTestId("content-card");

    const banner = screen.getByTestId("content-oki-banner");
    expect(banner.textContent).toContain("Промпты может написать OKI");
    expect(banner.textContent).not.toContain("Открыть чат");
    // Живая кнопка OKI: подставляет промпт в поле ввода
    fireEvent.change(screen.getByTestId("content-prompt"), { target: { value: "кофе" } });
    fireEvent.click(screen.getByTestId("content-oki-write"));
    await waitFor(() =>
      expect((screen.getByTestId("content-prompt") as HTMLTextAreaElement).value).toBe(
        "Готовый промпт от OKI",
      ),
    );
    expect(writeContentPrompt).toHaveBeenCalledWith({
      data: { model: "muse-video-2", draft: "кофе", aspect: "9:16" },
    });
    fireEvent.change(screen.getByTestId("content-prompt"), { target: { value: "" } });
    // Стекло на плашке, без второй строки фильтров, без «Готово к выходу» и «Медиаплан»
    expect(screen.getByTestId("content-panel-glass").className).toMatch(/backdrop-blur-xl/);
    expect(screen.getByTestId("content-panel-glass").className).toMatch(/border-white\/15/);
    expect(screen.queryByText("Ещё не в плане")).toBeNull();
    expect(screen.queryByTestId("content-filter-ready-only")).toBeNull();
    expect(screen.queryByTestId("library-open-mediaplan")).toBeNull();
    expect(screen.queryByTestId("content-create-btn")).toBeNull();
    fireEvent.click(screen.getByTestId("content-oki-banner-close"));
    expect(screen.queryByTestId("content-oki-banner")).toBeNull();

    // Открываем меню моделей: есть все 3 режима (Картинка, Видео, Аватар), HeyGen скрыт
    fireEvent.click(screen.getByTestId("content-model"));
    const modelTabs = screen.getByTestId("content-model-tabs");
    expect(modelTabs.className).toContain("grid-cols-2");
    expect(modelTabs.className).not.toContain("grid-cols-3");
    const tabNames = Array.from(modelTabs.querySelectorAll('[role="tab"]')).map(
      (el) => el.textContent,
    );
    expect(tabNames).toEqual(["Видео", "Картинка"]);
    expect(screen.queryByRole("tab", { name: "Аватар" })).toBeNull();
    const modelTabVideo = screen.getByRole("tab", { name: "Видео" });

    // По умолчанию уже выбрана Muse Video 2.0
    fireEvent.click(modelTabVideo);
    fireEvent.click(screen.getAllByText("Muse Video 2.0").at(-1)!);
    expect(screen.getByTestId("content-model").textContent).toContain("Muse Video 2.0");
    expect(screen.getByTestId("content-slot-firstFrame")).toBeTruthy();
    expect(screen.getByTestId("content-slot-imageRefs")).toBeTruthy();
    expect(screen.getByTestId("content-slot-videoRefs")).toBeTruthy();
    expect(screen.getByTestId("content-slot-audioRefs")).toBeTruthy();
    expect(screen.queryByTestId("content-slot-lastFrame")).toBeNull();
    expect(screen.getByTestId("content-sound-builtin").textContent).toContain("Звук встроен");
    expect(screen.getByTestId("content-cost").textContent).toContain("36");

    // Переключаемся на Google Omni Flash -> только firstFrame и imageRefs
    fireEvent.click(screen.getByTestId("content-model"));
    fireEvent.click(screen.getByText("Google Omni Flash"));
    expect(screen.getByTestId("content-slot-firstFrame")).toBeTruthy();
    expect(screen.getByTestId("content-slot-imageRefs")).toBeTruthy();
    expect(screen.queryByTestId("content-slot-lastFrame")).toBeNull();
    expect(screen.queryByTestId("content-slot-audioRefs")).toBeNull();
    expect(screen.getByTestId("content-cost").textContent).toContain("54");
  });

  it("подставляет референс с карточки («Использовать как референс») и из галереи, и запускает генерацию прямо в сетку", async () => {
    wrap();
    const cards = await screen.findAllByTestId("content-card");
    expect(cards).toHaveLength(2);

    // На карточках есть компактный бейдж модели и качества внизу слева
    const badges = screen.getAllByTestId("content-card-model-badge").map((el) => el.textContent);
    expect(badges).toEqual(
      expect.arrayContaining(["Nano Banana Pro 2K", "Seedance 2.0 Fast 720p"]),
    );

    // Вверху слева на карточке 3 hover-кнопки в порядке: Скрыть, Скачать, Взять как референс
    const firstActions = screen.getAllByTestId("content-card-actions")[0]!;
    const actionLabels = Array.from(firstActions.children).map((el) =>
      el.getAttribute("aria-label"),
    );
    expect(actionLabels).toEqual(["Скрыть", "Скачать", "Взять как референс", "Удалить"]);

    // «Использовать как референс» на видео-карточке заполняет videoRefs в активной видео-модели Muse Video 2.0
    const useRefButtons = screen.getAllByTestId("content-card-use-ref");
    fireEvent.click(useRefButtons[1]!);
    await waitFor(() =>
      expect(screen.getByTestId("content-model").textContent).toContain("Muse Video 2.0"),
    );
    expect(screen.queryByTestId("content-slot-videoRefs")).toBeNull(); // слот заполнен чипом референса

    // Вводим промпт и запускаем генерацию
    fireEvent.change(screen.getByTestId("content-prompt"), {
      target: { value: "Ночной проспект под дождём" },
    });
    fireEvent.click(screen.getByTestId("content-generate"));

    await waitFor(() => expect(createGeneration).toHaveBeenCalledTimes(1));
    expect(createGeneration.mock.calls[0]?.[0]).toMatchObject({
      data: {
        model: "muse-video-2",
        prompt: "Ночной проспект под дождём",
        aspect: "9:16",
        params: expect.objectContaining({
          duration: 6,
          quality: "720p",
          sound: true,
          ref_videoRefs: "https://cdn.example.com/vid-1.mp4",
        }),
      },
    });

    // Новый элемент сразу появился первой плиткой генерации, поле промпта очистилось и не заблокировано
    await waitFor(() => expect(screen.getAllByTestId("content-card")).toHaveLength(3));
    const genTile = screen.getByTestId("content-card-generating");
    expect(genTile).toHaveClass("aspect-[9/16]");
    expect(genTile.textContent).toContain("Видео");
    const promptInput = screen.getByTestId("content-prompt") as HTMLTextAreaElement;
    await waitFor(() => expect(promptInput.value).toBe(""));
    expect(promptInput.disabled).toBe(false);
  });

  it("выбирает референс из галереи через слот в режиме Картинки", async () => {
    wrap();
    await screen.findAllByTestId("content-card");

    fireEvent.click(screen.getByTestId("content-model"));
    fireEvent.click(screen.getByRole("tab", { name: "Картинка" }));
    fireEvent.click(screen.getByText("Nano Banana Pro"));

    fireEvent.click(screen.getByTestId("content-slot-refs"));
    fireEvent.click(screen.getByTestId("content-slot-gallery"));
    const item = await screen.findByTestId("content-gallery-item-img-1");
    fireEvent.click(item);

    // Слот refs теперь заполнен
    expect(screen.queryByTestId("content-slot-refs")).toBeNull();
    fireEvent.change(screen.getByTestId("content-prompt"), {
      target: { value: "Обложка для Reels" },
    });
    fireEvent.click(screen.getByTestId("content-generate"));

    await waitFor(() => expect(createGeneration).toHaveBeenCalledTimes(1));
    expect(createGeneration.mock.calls[0]?.[0]).toMatchObject({
      data: {
        model: "nano-banana-pro",
        prompt: "Обложка для Reels",
        params: expect.objectContaining({
          ref_refs: "https://cdn.example.com/img-1.jpg",
        }),
      },
    });
  });

  it("соблюдает монохромную палитру и копирайт xReels без цветных акцентов и упоминаний сторонних сервисов", () => {
    for (const file of [
      "src/components/cabinet/ContentGenerationPanel.tsx",
      "src/components/cabinet/ContentItemModal.tsx",
      "src/components/cabinet/MyContent.tsx",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(
        /\b(?:bg|text|border|ring|from|to|via)-(?:emerald|green|lime|teal|sky|blue|indigo|violet|purple|fuchsia|yellow|amber|peach)\b/,
      );
      expect(src, file).not.toMatch(/Virale|ChatPlace|Kie\.ai|Zernio/i);
    }
  });
});

describe("«Мой контент»: очевидная кнопка раскрытия панели", () => {
  it("подписывает кнопку «Референсы и настройки» / «Свернуть» и переключает её", async () => {
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: true,
      media: q,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      wrap();
      await screen.findAllByTestId("content-card");
      const toggle = screen.getByTestId("content-panel-toggle");
      const label = () => screen.getByTestId("content-panel-toggle-label").textContent;
      const expectFor = (expanded: boolean) =>
        expect(label()).toBe(expanded ? "Свернуть" : "Референсы и настройки");
      expect(toggle.className).not.toMatch(/2E2E2E|green|emerald|purple|violet|yellow|blue/i);
      const first = toggle.getAttribute("aria-expanded") === "true";
      expectFor(first);
      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe(String(!first));
      expectFor(!first);
      fireEvent.click(toggle);
      expectFor(first);
      expect(first).toBe(false);
    } finally {
      window.matchMedia = orig;
    }
  });
});

describe("«Мой контент»: отрисовка вкладки шаблонов", () => {
  it("оставляет витрину по нишам и возвращает пользователя к его контенту", async () => {
    wrap();
    await screen.findAllByTestId("content-card");
    fireEvent.click(screen.getByTestId("content-tab-templates"));
    const templates = await screen.findByTestId("my-content-templates");
    await waitFor(() => expect(templates.textContent).toContain("Витрина видео-шаблонов по нишам"));
    expect(screen.getByTestId("one-click-video-templates")).toBeTruthy();
    expect(templates.children).toHaveLength(1);
    const page = screen.getByTestId("my-content").textContent ?? "";
    for (const title of ["Трендовые видеошаблоны", "Трендовые фотошаблоны", "Шаблоны сообщества"]) {
      expect(page).not.toContain(title);
    }
    expect(templates.textContent).not.toMatch(
      /Seedance|Nano Banana|Kling|Muse Video|GPT Image|HappyWan|HeyGen/,
    );
    fireEvent.click(screen.getByTestId("content-tab-all"));
    expect(await screen.findAllByTestId("content-card")).toHaveLength(2);
    expect(screen.queryByTestId("my-content-templates")).toBeNull();
  });
});
