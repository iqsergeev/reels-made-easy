import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";

const mocks = vi.hoisted(() => ({
  plan: vi.fn(),
  save: vi.fn(),
  update: vi.fn(),
  rewrite: vi.fn(),
  backgrounds: vi.fn(),
  schedule: vi.fn(),
}));
vi.mock("@/lib/carousel.functions", () => ({
  carouselAiAccess: async () => ({ ok: true, allowed: true }),
  planCarousel: mocks.plan,
  saveCarousel: mocks.save,
  updateCarousel: mocks.update,
  rewriteCarouselSlide: mocks.rewrite,
  startCarouselBackgrounds: mocks.backgrounds,
}));
vi.mock("@/lib/content.functions", () => ({
  scheduleGeneratedContent: mocks.schedule,
}));
vi.mock("@/components/cabinet/CarouselParts", () => ({
  SlideCanvas: () => null,
  SlideEditDialog: () => null,
  SlideEditorPanel: ({
    slide,
    index,
    total,
    onPrev,
    onNext,
    onChange,
    onRewrite,
  }: {
    slide: { title: string; subtitle: string };
    index: number;
    total: number;
    onPrev: () => void;
    onNext: () => void;
    onChange: (p: { title?: string }) => void;
    onRewrite: () => void;
  }) => (
    <div data-testid="carousel-slide-editor">
      <span>
        Слайд {index + 1} из {total}
      </span>
      <button type="button" data-testid="carousel-editor-prev" disabled={index <= 0} onClick={onPrev}>
        Назад
      </button>
      <button type="button" data-testid="carousel-editor-next" disabled={index >= total - 1} onClick={onNext}>
        Далее
      </button>
      <input
        data-testid="carousel-edit-title"
        value={slide.title}
        onChange={(e) => onChange({ title: e.target.value })}
      />
      <button type="button" data-testid="carousel-rewrite-slide" onClick={onRewrite}>
        Перепиши этот слайд
      </button>
    </div>
  ),
  SlidePngPreviewDialog: () => null,
  CarouselThemeBar: () => null,
  BgProgress: () => null,
  copyText: vi.fn(),
  runExport: vi.fn(),
  runPngExport: vi.fn(),
  useCarouselBackgrounds: () => ({ bgs: [], statuses: [] }),
}));

import { CarouselEditor } from "@/components/cabinet/CarouselEditor";
import type { CarouselDoc } from "@/lib/carousel";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it("показывает план выбранного аккаунта и сохраняет именно отредактированный текст", async () => {
  vi.useFakeTimers();
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
  mocks.plan.mockResolvedValue({
    ok: true,
    plan: {
      label: "ВЕЛО",
      slides: [
        { title: "Как выбрать шлем", subtitle: "Начни с посадки" },
        { title: "Проверь ремни", subtitle: "Они не должны давить" },
        { title: "Примерь", subtitle: "Сохрани памятку" },
      ],
      cta: "Сохрани",
      caption: "Памятка для велосипедистов",
    },
  });
  mocks.save.mockImplementation(async ({ data }: { data: { doc: CarouselDoc } }) => ({
    ok: true,
    id: "doc1",
    doc: data.doc,
  }));
  mocks.update.mockResolvedValue({ ok: true });
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <CarouselEditor
        onOpenReady={vi.fn()}
        authorAccounts={[
          { id: "a1", platform: "instagram", username: "coffee" },
          { id: "a2", platform: "instagram", username: "bike" },
        ]}
      />
    </LangProvider>,
  );
  for (let i = 0; i < 6; i++) fireEvent.click(screen.getByTestId("carousel-skip"));
  expect(screen.getByTestId("production-author-account")).toHaveValue("");
  fireEvent.change(screen.getByTestId("production-author-account"), { target: { value: "a2" } });
  fireEvent.click(screen.getByTestId("carousel-send"));
  expect(mocks.plan).toHaveBeenCalledExactlyOnceWith({
    data: expect.objectContaining({ source: { kind: "instagram", accountId: "a2" }, lang: "ru" }),
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3500);
  });
  expect(screen.getByTestId("carousel-author-source")).toHaveTextContent("@bike");
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.backgrounds).not.toHaveBeenCalled();
  const title = screen.getByRole("textbox", { name: "Заголовок слайда 1" });
  fireEvent.change(title, { target: { value: "" } });
  expect(screen.getByTestId("carousel-generate")).toBeDisabled();
  fireEvent.change(title, { target: { value: "Четыре совета по велошлемам" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Текст слайда 1" }), {
    target: { value: "Проверь размер" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Подпись к посту" }), {
    target: { value: "Моя готовая подпись" },
  });
  fireEvent.click(screen.getByTestId("carousel-generate"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3600);
  });
  expect(mocks.save).toHaveBeenCalledTimes(1);
  const doc = mocks.save.mock.calls[0]?.[0]?.data.doc as CarouselDoc;
  expect(doc.slides[0]).toMatchObject({
    title: "Четыре совета по велошлемам",
    subtitle: "Проверь размер",
  });
  expect(doc.caption).toBe("Моя готовая подпись");
  expect(mocks.backgrounds).not.toHaveBeenCalled();
  expect(screen.getByTestId("carousel-result")).toBeInTheDocument();
  expect(screen.getByTestId("carousel-chat-summary")).toBeInTheDocument();
});

it("план и готовая карусель поддерживают локальное добавление, перестановку, удаление и навигацию слайдов", async () => {
  vi.useFakeTimers();
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    value: vi.fn(),
    configurable: true,
    writable: true,
  });
  mocks.plan.mockResolvedValue({
    ok: true,
    plan: {
      label: "ТЕСТ",
      slides: [
        { title: "Обложка", subtitle: "Первый слайд" },
        { title: "Второй", subtitle: "Текст 2" },
        { title: "Третий", subtitle: "Текст 3" },
        { title: "Финал", subtitle: "Призыв" },
      ],
      cta: "Сохрани",
      caption: "Подпись",
    },
  });
  mocks.save.mockImplementation(async ({ data }: { data: { doc: CarouselDoc } }) => ({
    ok: true,
    id: "doc2",
    doc: data.doc,
  }));
  mocks.update.mockResolvedValue({ ok: true });
  mocks.rewrite.mockResolvedValue({ ok: true, title: "Обновлённый заголовок", subtitle: "Обновлённый текст", ai: true });

  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <CarouselEditor onOpenReady={vi.fn()} authorAccounts={[]} />
    </LangProvider>,
  );

  expect(screen.getByTestId("carousel-step-bar")).toBeInTheDocument();
  for (let i = 0; i < 6; i++) fireEvent.click(screen.getByTestId("carousel-skip"));
  fireEvent.click(screen.getByTestId("carousel-send"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3500);
  });

  // Локальное добавление и перестановка в плане не вызывают planCarousel повторно
  fireEvent.click(screen.getByTestId("carousel-plan-add"));
  expect(mocks.plan).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("textbox", { name: "Заголовок слайда 5" })).toBeInTheDocument();
  fireEvent.click(screen.getByTestId("carousel-plan-remove-3"));
  expect(screen.queryByRole("textbox", { name: "Заголовок слайда 5" })).toBeNull();

  // Собираем карусель
  fireEvent.click(screen.getByTestId("carousel-generate"));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(3600);
  });

  expect(screen.getByTestId("carousel-slide-counter")).toHaveTextContent("1 / 4");
  fireEvent.click(screen.getByTestId("carousel-nav-next"));
  expect(screen.getByTestId("carousel-slide-counter")).toHaveTextContent("2 / 4");

  // Перестановка слайда 2 вправо (на позицию 3)
  fireEvent.click(screen.getByTestId("carousel-move-right"));
  expect(screen.getByTestId("carousel-slide-counter")).toHaveTextContent("3 / 4");
  expect(mocks.update).toHaveBeenCalled();

  // Добавление нового слайда
  fireEvent.click(screen.getByTestId("carousel-add-slide"));
  expect(screen.getByTestId("carousel-slide-counter")).toHaveTextContent("4 / 5");

  // ИИ-переписывание активного слайда
  fireEvent.click(screen.getByTestId("carousel-rewrite-slide"));
  await act(async () => {
    await Promise.resolve();
  });
  expect(mocks.rewrite).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId("carousel-edit-title")).toHaveValue("Обновлённый заголовок");

  // Удаление активного слайда
  fireEvent.click(screen.getByTestId("carousel-delete-slide"));
  expect(screen.getByTestId("carousel-slide-counter")).toHaveTextContent("4 / 4");

  // Меню «Скачать» и кнопка «В медиаплан»
  expect(screen.getByTestId("carousel-to-mediaplan")).toBeInTheDocument();
  fireEvent.click(screen.getByTestId("carousel-download-menu"));
  expect(screen.getByTestId("carousel-archive")).toBeInTheDocument();
  expect(screen.getByTestId("carousel-pdf")).toBeInTheDocument();
});

it("Карусели: при входе нет дублирующих шаблонов и галереи стилей - сразу чат генерации с темой", () => {
  render(
    <LangProvider initialLang="ru" initialSource="saved">
      <CarouselEditor onOpenReady={vi.fn()} authorAccounts={[]} />
    </LangProvider>,
  );
  expect(screen.queryByTestId("carousel-templates")).toBeNull();
  expect(screen.queryAllByTestId(/^carousel-template-/)).toHaveLength(0);
  expect(screen.getByTestId("carousel-chat")).toBeTruthy();
  expect(screen.getByTestId("carousel-topic-input")).toBeTruthy();
});
