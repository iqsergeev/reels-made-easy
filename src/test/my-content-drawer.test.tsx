import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MyContent } from "@/components/cabinet/MyContent";
import type { CabinetCalendarItem } from "@/lib/cabinet.functions";
import { LangProvider } from "@/lib/i18n";
import { clearGeneratedCache } from "@/lib/generated-cache";

vi.mock("@/lib/content.functions", () => ({
  listGeneratedContent: vi.fn(async () => ({
    ok: true,
    live: false,
    items: [
      {
        id: "gen-img-1",
        kind: "image",
        model: "nano-banana-2",
        prompt: "Обложка для поста #reels #маркетинг",
        params: { size: "1K" },
        status: "ready",
        url: "https://storage.test/img-1.jpg",
        live: false,
        aspect: "4:5",
        hidden: false,
        createdAt: "2026-12-18T10:00:00Z",
      },
      {
        id: "gen-vid-pending",
        kind: "video",
        model: "seedance-2-fast",
        prompt: "Ролик в работе",
        params: {},
        status: "processing",
        url: null,
        live: true,
        aspect: "9:16",
        hidden: false,
        createdAt: "2026-12-18T11:00:00Z",
      },
      {
        id: "gen-vid-ready",
        kind: "video",
        model: "seedance-2-pro",
        prompt: "Ночной мегаполис",
        params: { quality: "720p", duration: 6 },
        status: "ready",
        url: "https://storage.test/vid-ready.mp4",
        live: false,
        aspect: "9:16",
        hidden: false,
        createdAt: "2026-12-18T09:00:00Z",
      },
    ],
  })),
  setGeneratedHidden: vi.fn(async () => ({ ok: true })),
  updateCarousel: vi.fn(),
}));

const nowMs = Date.parse("2026-12-18T12:00:00Z");

const reel = (id: string, hook: string, publishStatus: CabinetCalendarItem["publishStatus"], scheduledFor: string): CabinetCalendarItem => ({
  id,
  hook,
  caption: "Подпись к ролику",
  codeWord: "",
  reward: "",
  lang: "ru",
  kind: "regular",
  publishStatus,
  scheduledFor,
  url: "https://storage.test/" + id + ".mp4",
  downloadUrl: "https://storage.test/" + id + ".mp4",
  createdAt: "2026-12-18T09:00:00Z",
});

afterEach(() => {
  cleanup();
  clearGeneratedCache();
});

describe("«Мой контент»: сетка, поп-ап просмотра, лента миниатюр и плитка генерации", () => {
  it("показывает 4/2-колоночную сетку, плитку генерации, открывает поп-ап с лентой миниатюр, переключением и закрытием по Esc/фону", async () => {
    const onOpenProduction = vi.fn();
    const items: CabinetCalendarItem[] = [
      reel("r-ready", "Ролик в плане", "none", "2026-12-20T10:00:00+03:00"),
      reel("r-pub", "Опубликованный ролик", "published", "2026-12-17T10:00:00+03:00"),
    ];
    render(
      <LangProvider initialLang="ru" initialSource="saved">
        <MyContent
          items={items}
          nowMs={nowMs}
          views={new Map()}
          reelCard={(it) => <div data-testid="mock-reel-actions">Действия: {it.hook}</div>}
          onOpenDay={() => {}}
          onOpenProduction={onOpenProduction}
        />
      </LangProvider>,
    );

    const contentGrid = await screen.findByTestId("content-grid");
    expect(contentGrid).toHaveClass("grid-cols-2", "lg:grid-cols-4");
    expect(within(contentGrid).getAllByTestId("content-card")).toHaveLength(3);

    // Плитка генерации (processing) идёт первой с бейджем типа «Видео» и без процентов/таймеров
    const generatingTile = within(contentGrid).getByTestId("content-card-generating");
    expect(generatingTile).toHaveClass("aspect-[9/16]");
    expect(within(generatingTile).getByTestId("content-card-generating-badge")).toHaveTextContent("Видео");

    const libraryGrid = screen.getByTestId("library-grid");
    expect(within(libraryGrid).getAllByRole("listitem")).toHaveLength(2);

    // «Готово к выходу», «Медиаплан» и «Создать» убраны из «Моего контента»
    expect(screen.queryByTestId("content-filter-ready-only")).toBeNull();
    expect(screen.queryByTestId("library-open-mediaplan")).toBeNull();
    expect(screen.queryByTestId("content-create-btn")).toBeNull();

    // Клик по карточке генерации открывает центрированный поп-ап (не боковую шторку)
    const tagged = within(contentGrid).getAllByTestId("content-card").find((el) => el.textContent?.includes("#reels"))!;
    fireEvent.click(within(tagged).getAllByRole("button")[0]!);
    const modal = await screen.findByTestId("content-item-modal");
    expect(modal.className).toContain("bg-black/80");
    expect(modal.className).toContain("backdrop-blur-md");
    expect(screen.queryByTestId("content-item-drawer")).toBeNull();

    const detail = screen.getByTestId("content-detail");
    expect(within(detail).getByText("#reels")).toBeInTheDocument();
    expect(within(detail).getByText("#маркетинг")).toBeInTheDocument();
    expect(within(detail).getByTestId("content-modal-model")).toHaveTextContent("Nano Banana 2");
    expect(within(detail).getByTestId("content-modal-params").textContent).toContain("1K");
    expect(within(detail).getByTestId("content-modal-params").textContent).toContain("4:5");

    // Лента миниатюр внизу: активный элемент с белой рамкой, клик переключает на видео без закрытия
    const strip = within(modal).getByTestId("content-modal-strip");
    expect(within(strip).getByTestId("content-modal-thumb-gen-img-1")).toHaveAttribute("aria-current", "true");
    expect(within(strip).getByTestId("content-modal-thumb-gen-img-1").className).toContain("ring-white");

    fireEvent.click(within(strip).getByTestId("content-modal-thumb-gen-vid-ready"));
    expect(within(detail).getByTestId("content-modal-model")).toHaveTextContent("Seedance 2.0 Pro");
    expect(within(detail).getByTestId("content-modal-params").textContent).toContain("720p");
    expect(within(detail).getByTestId("content-modal-params").textContent).toContain("6 сек");
    expect(within(strip).getByTestId("content-modal-thumb-gen-vid-ready")).toHaveAttribute("aria-current", "true");

    // Переключение стрелкой влево возвращает на картинку
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(within(detail).getByTestId("content-modal-model")).toHaveTextContent("Nano Banana 2");

    // Закрытие по Esc
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("content-item-modal")).toBeNull());

    // Открытие снова и закрытие кликом по фону
    fireEvent.click(within(tagged).getAllByRole("button")[0]!);
    const modal2 = await screen.findByTestId("content-item-modal");
    fireEvent.click(modal2);
    await waitFor(() => expect(screen.queryByTestId("content-item-modal")).toBeNull());

    // Клик по карточке ролика открывает тот же центрированный поп-ап (не правую шторку!) с действиями reelCard и общей лентой миниатюр
    fireEvent.click(within(screen.getByTestId("library-grid")).getAllByRole("button")[0]!);
    const reelModal = await screen.findByTestId("content-item-modal");
    expect(screen.queryByTestId("content-item-drawer")).toBeNull();
    const panel = within(reelModal).getByTestId("library-panel");
    expect(within(panel).getByTestId("mock-reel-actions")).toHaveTextContent(/Действия: (Ролик в плане|Опубликованный ролик)/);
    expect(within(reelModal).getByTestId("content-modal-strip")).toBeInTheDocument();
    expect(within(reelModal).getByTestId("content-modal-thumb-r-ready")).toBeInTheDocument();
    expect(within(reelModal).getByTestId("content-modal-thumb-gen-img-1")).toBeInTheDocument();
    // Переключение из ролика на сгенерированную картинку по общей ленте миниатюр
    fireEvent.click(within(reelModal).getByTestId("content-modal-thumb-gen-img-1"));
    expect(within(reelModal).getByTestId("content-modal-model")).toHaveTextContent("Nano Banana 2");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("content-item-modal")).toBeNull());
  });
});
