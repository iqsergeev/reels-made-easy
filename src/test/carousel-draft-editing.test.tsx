import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LangProvider } from "@/lib/i18n";

const mocks = vi.hoisted(() => ({ plan: vi.fn(), save: vi.fn(), backgrounds: vi.fn() }));
vi.mock("@/lib/carousel.functions", () => ({
  carouselAiAccess: async () => ({ ok: true, allowed: true }),
  planCarousel: mocks.plan,
  saveCarousel: mocks.save,
  startCarouselBackgrounds: mocks.backgrounds,
  updateCarousel: vi.fn(),
}));
vi.mock("@/components/cabinet/CarouselParts", () => ({
  SlideCanvas: () => null,
  SlideEditDialog: () => null,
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
